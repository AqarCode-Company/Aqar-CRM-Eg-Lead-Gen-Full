/**
 * The private link a client opens to read an issued proposal and decide it, without an account.
 *
 * The rules come from owner decision 7 (docs/architecture/general-plan.md), recorded in D-016:
 *   - only an issued proposal has a link, and it ends with the proposal's own validity;
 *   - one link per proposal is live, a new one replaces it, and it can be revoked at any time;
 *   - the secret is 32 random bytes. It is shown once, stored as a hash, and travels in the address
 *     after `#`, which a browser never sends to a server or to another site;
 *   - what the client reads is the list in `clientView`, and nothing is added to it by accident,
 *     because the row itself is never returned.
 *
 * A link that is unknown, expired, revoked or replaced gives one answer, so nobody learns which.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { hashToken } from './tokenAuth.js';
import { assertWritableWorkspace } from './workspaceGuard.js';
import type { ProposalStatus } from './commercialProposals.js';
import type { QuoteSnapshot } from './commercialQuote.js';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const DEFAULT_TIMEZONE = 'Africa/Cairo';

export const PUBLIC_PROPOSAL_ACTIONS: ReadonlySet<string> = new Set(['proposal-link-open', 'proposal-link-decide']);

const fail = (status: number, error: string, code: string): DbApiResult => ({ status, body: { error, code } });
const unavailable = () => fail(404, 'This link is not available.', 'link_unavailable');

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function usableTimezone(value: string | null | undefined): string {
  try {
    if (value) {
      new Intl.DateTimeFormat('en', { timeZone: value }).format(0);
      return value;
    }
  } catch {
    // A stored zone nobody knows must not make a client's link unusable.
  }
  return DEFAULT_TIMEZONE;
}

async function inTransaction(work: (client: PoolClient) => Promise<DbApiResult>): Promise<DbApiResult> {
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query(result.status < 400 ? 'commit' : 'rollback');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function audit(
  client: PoolClient,
  entry: { workspaceId: string; actorType: 'user' | 'system'; actorLabel: string; action: string; proposalId: string; next: object; fields: string[] },
): Promise<void> {
  await client.query(
    `insert into crm.audit_logs
       (id, workspace_id, actor_type, actor_label, action, entity, entity_id, previous_values, new_values, changed_fields)
     values ($1, $2, $3, $4, $5, 'commercial_proposal', $6, '{}'::jsonb, $7::jsonb, $8)`,
    [randomUUID(), entry.workspaceId, entry.actorType, entry.actorLabel, entry.action, entry.proposalId, JSON.stringify(entry.next), entry.fields],
  );
}

export async function proposalLinkCreate(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const proposalId = text(asRecord(body).id, 80);
  if (!proposalId) return fail(400, 'Which proposal?', 'no_id');
  return inTransaction(async (client) => {
    const { rows: [proposal] } = await client.query<{ status: ProposalStatus; timezone: string | null }>(
      `select p.status, w.timezone
         from crm.commercial_proposals p join crm.workspaces w on w.id = p.workspace_id
        where p.id = $1 and p.workspace_id = $2 for update of p`,
      [proposalId, user.uid],
    );
    if (!proposal) return fail(404, 'No such proposal.', 'not_found');
    if (proposal.status !== 'issued') return fail(409, 'Only an issued proposal has a client link.', 'not_issued');
    await client.query(
      'update crm.commercial_proposal_links set revoked_at = now() where workspace_id = $1 and proposal_id = $2 and revoked_at is null',
      [user.uid, proposalId],
    );
    const token = randomBytes(32).toString('base64url');
    // The link ends with the last day the document says the price is good for, in the workspace's
    // own calendar, so the page and the printed date cannot disagree.
    const { rows: [link] } = await client.query<{ expires_at: Date }>(
      `insert into crm.commercial_proposal_links (id, workspace_id, proposal_id, token_hash, expires_at, created_by_uid)
       select $1, p.workspace_id, p.id, $4, e.expires_at, $3
         from crm.commercial_proposals p
         cross join lateral (
           select ((p.issued_at at time zone $5)::date + p.validity_days + 1)::timestamp at time zone $5 as expires_at
         ) e
        where p.id = $2 and p.workspace_id = $3 and e.expires_at > now()
       returning expires_at`,
      [randomUUID(), proposalId, user.uid, hashToken(token), usableTimezone(proposal.timezone)],
    );
    if (!link) return fail(409, 'The proposal is past its validity. Revise it first.', 'proposal_expired');
    await audit(client, {
      workspaceId: user.uid, actorType: 'user', actorLabel: user.email ?? user.uid, action: 'commercial_proposal_link_create',
      proposalId, next: { expiresAt: link.expires_at.toISOString() }, fields: ['client_link'],
    });
    return { status: 200, body: { token, link: { expiresAt: link.expires_at.toISOString(), firstOpenedAt: null } } };
  });
}

export async function proposalLinkRevoke(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const proposalId = text(asRecord(body).id, 80);
  if (!proposalId) return fail(400, 'Which proposal?', 'no_id');
  return inTransaction(async (client) => {
    const revoked = await client.query(
      'update crm.commercial_proposal_links set revoked_at = now() where workspace_id = $1 and proposal_id = $2 and revoked_at is null',
      [user.uid, proposalId],
    );
    if (!revoked.rowCount) return fail(404, 'This proposal has no live link.', 'not_found');
    await audit(client, {
      workspaceId: user.uid, actorType: 'user', actorLabel: user.email ?? user.uid, action: 'commercial_proposal_link_revoke',
      proposalId, next: { revoked: true }, fields: ['client_link'],
    });
    return { status: 200, body: { ok: true } };
  });
}

type ClientRow = {
  link_id: string; workspace_id: string; proposal_id: string; is_demo: boolean; timezone: string | null;
  reference: string; client_name: string; language: 'ar' | 'en'; quote: QuoteSnapshot; validity_days: number; issued_at: Date;
  vat_rate_percent: string | null; vat_line_applies: boolean | null; vat_registration_number: string | null;
  status: ProposalStatus; decided_at: Date | null; decided_by_client_name: string | null;
};

/** The live link and its proposal. The decision passes `lock`, so two of them cannot both win. */
async function findByToken(client: Pick<PoolClient, 'query'>, token: string, lock = false): Promise<ClientRow | null> {
  const { rows } = await client.query<ClientRow>(
    `select l.id as link_id, l.workspace_id, l.proposal_id, w.is_demo, w.timezone, p.reference, p.client_name, p.language, p.quote,
            p.validity_days, p.issued_at, p.vat_rate_percent, p.vat_line_applies, p.vat_registration_number, p.status,
            p.decided_at, p.decided_by_client_name
       from crm.commercial_proposal_links l
       join crm.commercial_proposals p on p.workspace_id = l.workspace_id and p.id = l.proposal_id
       join crm.workspaces w on w.id = l.workspace_id
      where l.token_hash = $1 and l.revoked_at is null and l.expires_at > now()
        and p.status in ('issued', 'accepted', 'declined')${lock ? ' for update of p' : ''}`,
    [hashToken(token)],
  );
  return rows[0] ?? null;
}

/** Everything a client may read, named one by one. */
function clientView(row: ClientRow): Record<string, unknown> {
  const { quote } = row;
  return {
    reference: row.reference,
    clientName: row.client_name,
    language: row.language,
    timeZone: usableTimezone(row.timezone),
    issuedAt: row.issued_at.toISOString(),
    validityDays: row.validity_days,
    vat: {
      ratePercent: row.vat_rate_percent === null ? null : Number(row.vat_rate_percent),
      lineApplies: Boolean(row.vat_line_applies),
      registrationNumber: row.vat_registration_number,
    },
    quote: {
      currency: quote.currency,
      lines: quote.lines.map(({ id, label, amount, kind, unit }) => ({ id, label, amount, kind, ...(unit ? { unit } : {}) })),
      subtotal: quote.subtotal,
      // Why the discount was given and who gave it are the workspace's own business.
      discount: quote.discount ? { amount: quote.discount.amount, kind: quote.discount.kind, value: quote.discount.value, reason: '', actor: '' } : null,
      total: quote.total,
      ...(quote.monthlyTotal ? { monthlyTotal: quote.monthlyTotal } : {}),
      ...(quote.yearlyTotal ? { yearlyTotal: quote.yearlyTotal } : {}),
      validityDays: quote.validityDays,
      notes: quote.notes,
    },
    status: row.status,
    decidedAt: row.decided_at?.toISOString() ?? null,
    decidedBy: row.decided_by_client_name,
  };
}

async function openLink(token: string): Promise<DbApiResult> {
  const pool = getDbPool();
  const row = await findByToken(pool, token);
  if (!row) return unavailable();
  await pool.query(
    'update crm.commercial_proposal_links set first_opened_at = coalesce(first_opened_at, now()), last_opened_at = now() where id = $1',
    [row.link_id],
  );
  return { status: 200, body: { proposal: clientView(row) } };
}

async function decideThroughLink(token: string, payload: Record<string, unknown>): Promise<DbApiResult> {
  const decision = text(payload.decision, 20);
  if (decision !== 'accepted' && decision !== 'declined') return fail(400, 'Accept or decline.', 'bad_request');
  const name = text(payload.name, 160);
  if (!name) return fail(400, 'A name is required.', 'name_required');
  const reason = text(payload.reason, 2000) || null;
  if (decision === 'declined' && !reason) return fail(400, 'A declined proposal has to say why.', 'reason_required');
  return inTransaction(async (client) => {
    const row = await findByToken(client, token, true);
    if (!row || row.is_demo) return unavailable();
    if (row.status !== 'issued') return fail(409, 'This proposal is already decided.', 'already_decided');
    const { rows: [decided] } = await client.query<{ decided_at: Date }>(
      `update crm.commercial_proposals
          set status = $3, decision_reason = $4, decided_by_client_name = $5, decided_at = now(), updated_at = now()
        where id = $1 and workspace_id = $2 and status = 'issued'
          and exists (select 1 from crm.commercial_proposal_links where id = $6 and revoked_at is null and expires_at > now())
        returning decided_at`,
      [row.proposal_id, row.workspace_id, decision, reason, name, row.link_id],
    );
    if (!decided) return unavailable();
    await audit(client, {
      workspaceId: row.workspace_id, actorType: 'system', actorLabel: `client: ${name}`, action: `commercial_proposal_${decision}`,
      proposalId: row.proposal_id, next: { status: decision, reason, decidedByClientName: name }, fields: ['status', 'decision_reason', 'decided_by_client_name'],
    });
    return { status: 200, body: { proposal: clientView({ ...row, status: decision, decided_at: decided.decided_at, decided_by_client_name: name }) } };
  });
}

/** Called before authentication, for the two actions in PUBLIC_PROPOSAL_ACTIONS and nothing else. */
export async function handlePublicProposalAction(action: string, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const token = text(payload.token, 80);
  if (!TOKEN_PATTERN.test(token)) return unavailable();
  return action === 'proposal-link-decide' ? decideThroughLink(token, payload) : openLink(token);
}
