/**
 * Commercial proposals: the priced offer a client receives.
 *
 * A proposal is not an assistant proposal (an AI change suggestion) and not a website pricing plan
 * (the published price list). Those two are its inputs: the tier and add-ons come from the price
 * list, and the document is the thing the client is sent. docs/domain/commercial-proposal.md records
 * the ownership decision.
 *
 * The server does not re-price a quote, and it does not trust the figures either. It checks that the
 * catalogue the client priced from is still the published one (tier and add-on prices match), that
 * the document's own lines add up to its subtotal, and that subtotal minus discount is the total.
 * A stale tab therefore cannot save yesterday's price as today's proposal.
 *
 * Every statement is scoped by the authenticated workspace. Status is never written by the save:
 * issue, decision and revision are conditional updates inside a transaction that also records the
 * audit row, so two concurrent requests cannot both win.
 */
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';

export const PROPOSAL_STATUSES = ['draft', 'issued', 'accepted', 'declined', 'superseded'] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export type QuoteLine = { id: string; label: string; amount: number; kind: string; unit?: string };
export type QuoteSnapshot = {
  currency: string;
  lines: QuoteLine[];
  subtotal: number;
  discount: { amount: number; kind: 'percent' | 'amount'; value: number; reason: string; actor: string } | null;
  total: number;
  monthlyTotal?: number;
  yearlyTotal?: number;
  validityDays: number;
  notes: string[];
};

export type ProposalPayload = {
  id: string;
  reference: string | null;
  clientName: string;
  companyId: string | null;
  tierId: string;
  addonIds: string[];
  extraPages: number;
  currency: string;
  language: 'ar' | 'en';
  discountKind: 'none' | 'percent' | 'amount';
  discountValue: number | null;
  discountReason: string | null;
  discountActor: string | null;
  subtotal: number;
  discountTotal: number;
  total: number;
  monthlyTotal: number | null;
  yearlyTotal: number | null;
  validityDays: number;
  quote: QuoteSnapshot;
  status: ProposalStatus;
  version: number;
  supersedesId: string | null;
  decisionReason: string | null;
  issuedAt: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

const COLUMNS = `id, reference, client_name, company_id, tier_id, addon_ids, extra_pages, currency,
  language, discount_kind, discount_value, discount_reason, discount_actor, subtotal_egp,
  discount_egp, total_egp, monthly_egp, yearly_egp, validity_days, quote, status, version,
  supersedes_id, decision_reason, issued_at, decided_at, created_at, updated_at`;

type Row = {
  id: string; reference: string | null; client_name: string; company_id: string | null; tier_id: string;
  addon_ids: string[]; extra_pages: number; currency: string; language: 'ar' | 'en';
  discount_kind: 'none' | 'percent' | 'amount'; discount_value: string | null;
  discount_reason: string | null; discount_actor: string | null; subtotal_egp: string;
  discount_egp: string; total_egp: string; monthly_egp: string | null; yearly_egp: string | null;
  validity_days: number; quote: QuoteSnapshot; status: ProposalStatus; version: number;
  supersedes_id: string | null; decision_reason: string | null; issued_at: Date | null;
  decided_at: Date | null; created_at: Date; updated_at: Date;
};

const num = (value: string | null): number | null => (value === null ? null : Number(value));

function toProposal(row: Row): ProposalPayload {
  return {
    id: row.id,
    reference: row.reference,
    clientName: row.client_name,
    companyId: row.company_id,
    tierId: row.tier_id,
    addonIds: row.addon_ids,
    extraPages: row.extra_pages,
    currency: row.currency,
    language: row.language,
    discountKind: row.discount_kind,
    discountValue: num(row.discount_value),
    discountReason: row.discount_reason,
    discountActor: row.discount_actor,
    subtotal: Number(row.subtotal_egp),
    discountTotal: Number(row.discount_egp),
    total: Number(row.total_egp),
    monthlyTotal: num(row.monthly_egp),
    yearlyTotal: num(row.yearly_egp),
    validityDays: row.validity_days,
    quote: row.quote,
    status: row.status,
    version: row.version,
    supersedesId: row.supersedes_id,
    decisionReason: row.decision_reason,
    issuedAt: row.issued_at ? row.issued_at.toISOString() : null,
    decidedAt: row.decided_at ? row.decided_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function text(value: unknown, max = 4000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function nullableText(value: unknown, max = 4000): string | null {
  const trimmed = text(value, max);
  return trimmed ? trimmed : null;
}

function fail(status: number, error: string, code?: string): DbApiResult {
  return { status, body: code ? { error, code } : { error } };
}

const round2 = (value: number): number => Math.round(value * 100) / 100;
const isMoney = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** What the published price list says, for the two checks the save makes against it. */
type PublishedPrices = { plans: Map<string, number>; addons: Map<string, number | null> };

async function publishedPrices(client: PoolClient | ReturnType<typeof getDbPool>): Promise<PublishedPrices> {
  const [plans, addons] = await Promise.all([
    client.query<{ id: string; price_egp: number }>('select id, price_egp from crm.website_pricing_plans'),
    client.query<{ id: string; price_egp: number | null }>('select id, price_egp from crm.website_pricing_addons'),
  ]);
  return {
    plans: new Map(plans.rows.map((row) => [row.id, Number(row.price_egp)])),
    addons: new Map(addons.rows.map((row) => [row.id, row.price_egp === null ? null : Number(row.price_egp)])),
  };
}

export type QuoteCheck =
  | { ok: true; quote: QuoteSnapshot }
  | { ok: false; code: 'bad_quote' | 'price_changed' | 'lines_do_not_add_up'; error: string };

/**
 * The quote, checked against itself and against the published price list.
 *
 * Pure, so the same rule is testable without a database. `tierPrice` and `addonPrices` are what the
 * catalogue publishes now; a line whose amount disagrees with them means the tab priced from an older
 * list, and saving it would issue a proposal for a price the product no longer charges.
 */
export function checkQuote(input: unknown, published: { tierPrice: number; addonPrices: Map<string, number | null> }): QuoteCheck {
  const raw = asRecord(input);
  const lines = Array.isArray(raw.lines) ? raw.lines.map(asRecord) : null;
  if (!lines || lines.length === 0) return { ok: false, code: 'bad_quote', error: 'A quote needs at least one line.' };
  const normalized: QuoteLine[] = [];
  for (const line of lines) {
    const id = text(line.id, 120);
    const label = text(line.label, 300);
    const amount = Number(line.amount);
    const kind = text(line.kind, 20);
    if (!id || !label || !isMoney(amount) || !kind) {
      return { ok: false, code: 'bad_quote', error: 'Every line needs an id, a label and a non-negative amount.' };
    }
    normalized.push({ id, label, amount: round2(amount), kind, ...(typeof line.unit === 'string' ? { unit: line.unit } : {}) });
  }
  const subtotal = round2(normalized.reduce((sum, line) => sum + line.amount, 0));
  if (!isMoney(Number(raw.subtotal)) || round2(Number(raw.subtotal)) !== subtotal) {
    return { ok: false, code: 'lines_do_not_add_up', error: 'The subtotal is not the sum of the quote lines.' };
  }

  const tierLine = normalized.find((line) => line.kind === 'tier');
  if (!tierLine || round2(tierLine.amount) !== round2(published.tierPrice)) {
    return { ok: false, code: 'price_changed', error: 'The tier price changed since this quote was built. Reload the price list.' };
  }
  for (const line of normalized.filter((entry) => entry.kind === 'addon')) {
    const addonId = line.id.startsWith('addon:') ? line.id : `addon:${line.id}`;
    if (!published.addonPrices.has(addonId)) {
      return { ok: false, code: 'price_changed', error: `The add-on ${addonId} is not on the published price list.` };
    }
    const publishedPrice = published.addonPrices.get(addonId) ?? null;
    if (publishedPrice !== null && round2(line.amount) !== round2(publishedPrice)) {
      return { ok: false, code: 'price_changed', error: 'An add-on price changed since this quote was built. Reload the price list.' };
    }
  }

  const discountRaw = raw.discount === null || raw.discount === undefined ? null : asRecord(raw.discount);
  let discount: QuoteSnapshot['discount'] = null;
  let discountTotal = 0;
  if (discountRaw) {
    const kind = text(discountRaw.kind, 10);
    const value = Number(discountRaw.value);
    const reason = text(discountRaw.reason, 300);
    const actor = text(discountRaw.actor, 160);
    if ((kind !== 'percent' && kind !== 'amount') || !Number.isFinite(value) || value <= 0) {
      return { ok: false, code: 'bad_quote', error: 'A discount needs a kind and a positive value.' };
    }
    if (!reason || !actor) {
      return { ok: false, code: 'bad_quote', error: 'A discount needs a reason and the name of whoever gave it.' };
    }
    if (kind === 'percent' && value > 100) return { ok: false, code: 'bad_quote', error: 'A percentage discount cannot exceed 100.' };
    if (kind === 'amount' && value > subtotal) return { ok: false, code: 'bad_quote', error: 'A discount cannot exceed the subtotal.' };
    discountTotal = round2(kind === 'percent' ? (subtotal * value) / 100 : value);
    discount = { amount: discountTotal, kind, value, reason, actor };
  }
  const total = round2(subtotal - discountTotal);
  if (!isMoney(Number(raw.total)) || round2(Number(raw.total)) !== total) {
    return { ok: false, code: 'lines_do_not_add_up', error: 'The total is not the subtotal minus the discount.' };
  }
  const monthlyTotal = raw.monthlyTotal === undefined || raw.monthlyTotal === null ? undefined : Number(raw.monthlyTotal);
  const yearlyTotal = raw.yearlyTotal === undefined || raw.yearlyTotal === null ? undefined : Number(raw.yearlyTotal);
  if ((monthlyTotal !== undefined && !isMoney(monthlyTotal)) || (yearlyTotal !== undefined && !isMoney(yearlyTotal))) {
    return { ok: false, code: 'bad_quote', error: 'A recurring total cannot be negative.' };
  }
  const validityDays = Math.trunc(Number(raw.validityDays));
  if (!Number.isFinite(validityDays) || validityDays < 1 || validityDays > 365) {
    return { ok: false, code: 'bad_quote', error: 'Validity has to be between 1 and 365 days.' };
  }
  return {
    ok: true,
    quote: {
      currency: text(raw.currency, 8) || 'EGP',
      lines: normalized,
      subtotal,
      discount,
      total,
      ...(monthlyTotal === undefined ? {} : { monthlyTotal: round2(monthlyTotal) }),
      ...(yearlyTotal === undefined ? {} : { yearlyTotal: round2(yearlyTotal) }),
      validityDays,
      notes: Array.isArray(raw.notes) ? raw.notes.map((note) => text(note, 500)).filter(Boolean) : [],
    },
  };
}

async function recordAudit(
  client: PoolClient,
  user: AuthUser,
  proposalId: string,
  action: string,
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
  changedFields: string[],
): Promise<void> {
  await client.query(
    `insert into crm.audit_logs
       (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
        previous_values, new_values, changed_fields)
     values ($1, $2, 'user', $3, $4, 'commercial_proposal', $5, $6::jsonb, $7::jsonb, $8)`,
    [randomUUID(), user.uid, user.email ?? user.uid, action, proposalId,
      JSON.stringify(previous), JSON.stringify(next), changedFields],
  );
}

async function loadOwned(pool: ReturnType<typeof getDbPool> | PoolClient, workspaceId: string, id: string): Promise<Row | null> {
  const found = await pool.query<Row>(`select ${COLUMNS} from crm.commercial_proposals where id = $1 and workspace_id = $2`, [id, workspaceId]);
  return found.rows[0] ?? null;
}

/**
 * The number an issued proposal is quoted by: the issue date and a slice of the row's own id, so it
 * is unique without a counter, and a client reading it back can be found by it.
 */
export function proposalReference(id: string, issuedAt: Date): string {
  const day = issuedAt.toISOString().slice(0, 10).replace(/-/g, '');
  return `CP-${day}-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}

export async function commercialProposalSave(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const pool = getDbPool();
  const requestedId = text(payload.id, 80);
  const id = requestedId || randomUUID();

  const client = await pool.connect();
  try {
    const existing = await loadOwned(client, user.uid, id);
    if (requestedId && !existing) return fail(404, 'No such proposal.', 'not_found');
    if (existing && existing.status !== 'draft') {
      return fail(409, 'Only a draft can be edited. Revise the issued proposal instead.', 'not_draft');
    }

    const clientName = 'clientName' in payload ? text(payload.clientName, 160) : (existing?.client_name ?? '');
    if (!clientName) return fail(400, 'A client name is required.', 'client_required');
    const tierId = 'tierId' in payload ? text(payload.tierId, 80) : (existing?.tier_id ?? '');
    if (!tierId) return fail(400, 'A tier is required.', 'tier_required');
    const addonIds = Array.isArray(payload.addonIds)
      ? payload.addonIds.map((entry) => text(entry, 120)).filter(Boolean)
      : (existing?.addon_ids ?? []);
    const extraPagesRaw = 'extraPages' in payload ? Number(payload.extraPages) : (existing?.extra_pages ?? 0);
    const extraPages = Number.isFinite(extraPagesRaw) ? Math.min(Math.max(Math.trunc(extraPagesRaw), 0), 200) : 0;
    const language = text(payload.language, 2) === 'en' ? 'en' : 'ar';
    const companyId = 'companyId' in payload ? nullableText(payload.companyId, 80) : (existing?.company_id ?? null);
    if (companyId) {
      const company = await client.query('select 1 from crm.companies where id = $1 and workspace_id = $2 and is_deleted = false', [companyId, user.uid]);
      if (!company.rowCount) return fail(400, 'Unknown company.', 'bad_company');
    }

    const prices = await publishedPrices(client);
    const tierPrice = prices.plans.get(tierId);
    if (tierPrice === undefined) return fail(400, 'That tier is not on the published price list.', 'bad_tier');
    for (const addonId of addonIds) {
      if (!prices.addons.has(addonId)) return fail(400, `The add-on ${addonId} is not on the published price list.`, 'bad_addon');
    }

    const checked = checkQuote(payload.quote, { tierPrice, addonPrices: prices.addons });
    if (!checked.ok) return fail(checked.code === 'price_changed' ? 409 : 400, checked.error, checked.code);
    const quote = checked.quote;

    const saved = await client.query<Row>(
      `insert into crm.commercial_proposals
         (id, workspace_id, client_name, company_id, tier_id, addon_ids, extra_pages, currency, language,
          discount_kind, discount_value, discount_reason, discount_actor, subtotal_egp, discount_egp,
          total_egp, monthly_egp, yearly_egp, validity_days, quote, created_by)
       values ($1,$2,$3,$4,$5,$6::text[],$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20::jsonb,$21)
       on conflict (id) do update set
         client_name = excluded.client_name,
         company_id = excluded.company_id,
         tier_id = excluded.tier_id,
         addon_ids = excluded.addon_ids,
         extra_pages = excluded.extra_pages,
         currency = excluded.currency,
         language = excluded.language,
         discount_kind = excluded.discount_kind,
         discount_value = excluded.discount_value,
         discount_reason = excluded.discount_reason,
         discount_actor = excluded.discount_actor,
         subtotal_egp = excluded.subtotal_egp,
         discount_egp = excluded.discount_egp,
         total_egp = excluded.total_egp,
         monthly_egp = excluded.monthly_egp,
         yearly_egp = excluded.yearly_egp,
         validity_days = excluded.validity_days,
         quote = excluded.quote,
         updated_at = now()
       where crm.commercial_proposals.workspace_id = excluded.workspace_id
         and crm.commercial_proposals.status = 'draft'
       returning ${COLUMNS}`,
      [id, user.uid, clientName, companyId, tierId, addonIds, extraPages, quote.currency, language,
        quote.discount?.kind ?? 'none', quote.discount?.value ?? null, quote.discount?.reason ?? null,
        quote.discount?.actor ?? null, quote.subtotal, quote.discount?.amount ?? 0, quote.total,
        quote.monthlyTotal ?? null, quote.yearlyTotal ?? null, quote.validityDays, JSON.stringify(quote), user.uid],
    );
    const row = saved.rows[0];
    if (!row) return fail(409, 'That proposal changed while it was being saved.', 'conflict');
    await recordAudit(client, user, id, existing ? 'commercial_proposal_update' : 'commercial_proposal_create',
      existing ? { status: existing.status, total: Number(existing.total_egp) } : {},
      { status: row.status, total: Number(row.total_egp), clientName }, ['client_name', 'quote', 'total_egp']);
    return { status: 200, body: { proposal: toProposal(row) } };
  } catch (error) {
    if ((error as { code?: string }).code === '23505') return fail(409, 'That proposal number is already taken.', 'reference_taken');
    throw error;
  } finally {
    client.release();
  }
}

export async function commercialProposalGet(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = text(asRecord(body).id, 80);
  if (!id) return fail(400, 'Which proposal?', 'no_id');
  const row = await loadOwned(getDbPool(), user.uid, id);
  if (!row) return fail(404, 'No such proposal.', 'not_found');
  return { status: 200, body: { proposal: toProposal(row) } };
}

export async function commercialProposalsPage(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const params: unknown[] = [user.uid];
  const clauses = ['workspace_id = $1'];

  const status = text(payload.status, 20);
  if (status && status !== 'all') {
    params.push(status);
    clauses.push(`status = $${params.length}`);
  }
  const search = text(payload.search, 120);
  if (search) {
    params.push(`%${search}%`);
    clauses.push(`(client_name ilike $${params.length} or coalesce(reference, '') ilike $${params.length})`);
  }
  const cursor = asRecord(payload.cursor);
  const cursorId = text(cursor.id, 80);
  const cursorAt = text(cursor.updatedAt, 40);
  if (cursorId && cursorAt) {
    params.push(cursorAt, cursorId);
    clauses.push(`(updated_at, id) < ($${params.length - 1}::timestamptz, $${params.length})`);
  }
  const limit = Math.min(Math.max(Math.trunc(Number(payload.limit)) || 30, 1), 100);
  params.push(limit + 1);
  const { rows } = await getDbPool().query<Row>(
    `select ${COLUMNS} from crm.commercial_proposals where ${clauses.join(' and ')}
      order by updated_at desc, id desc limit $${params.length}`,
    params,
  );
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  return {
    status: 200,
    body: {
      proposals: page.map(toProposal),
      hasMore,
      nextCursor: hasMore && last ? { updatedAt: last.updated_at, id: last.id } : null,
    },
  };
}

export async function commercialProposalIssue(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = text(asRecord(body).id, 80);
  if (!id) return fail(400, 'Which proposal?', 'no_id');
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const current = await client.query<Row>(`select ${COLUMNS} from crm.commercial_proposals
      where id = $1 and workspace_id = $2 for update`, [id, user.uid]);
    const row = current.rows[0];
    if (!row) {
      await client.query('rollback');
      return fail(404, 'No such proposal.', 'not_found');
    }
    if (row.status !== 'draft') {
      await client.query('rollback');
      return fail(409, `This proposal is ${row.status}; only a draft is issued.`, 'not_draft');
    }
    const issuedAt = new Date();
    const updated = await client.query<Row>(
      `update crm.commercial_proposals
          set status = 'issued', reference = $3, issued_at = $4, updated_at = now()
        where id = $1 and workspace_id = $2 and status = 'draft'
        returning ${COLUMNS}`,
      [id, user.uid, proposalReference(row.id, issuedAt), issuedAt],
    );
    const issued = updated.rows[0];
    if (!issued) {
      await client.query('rollback');
      return fail(409, 'The proposal changed while it was being issued.', 'conflict');
    }
    // A revision replaces its predecessor only when it is actually issued, so a draft revision never
    // takes a live proposal out of circulation.
    if (row.supersedes_id) {
      const predecessor = await client.query(
        `update crm.commercial_proposals set status = 'superseded', updated_at = now()
          where id = $1 and workspace_id = $2 and status in ('issued', 'accepted', 'declined')`,
        [row.supersedes_id, user.uid],
      );
      if (predecessor.rowCount !== 1) {
        await client.query('rollback');
        return fail(409, 'The proposal has already been replaced.', 'revision_conflict');
      }
    }
    await recordAudit(client, user, id, 'commercial_proposal_issue', { status: 'draft' },
      { status: 'issued', reference: issued.reference }, ['status', 'reference']);
    await client.query('commit');
    return { status: 200, body: { proposal: toProposal(issued) } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    if ((error as { code?: string }).code === '23505') return fail(409, 'That proposal number is already taken.', 'reference_taken');
    throw error;
  } finally {
    client.release();
  }
}

export async function commercialProposalDecide(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const id = text(payload.id, 80);
  const decision = text(payload.decision, 20);
  if (!id || (decision !== 'accepted' && decision !== 'declined')) {
    return fail(400, 'A proposal and a decision of accepted or declined are required.', 'bad_request');
  }
  const reason = nullableText(payload.reason, 2000);
  if (decision === 'declined' && !reason) return fail(400, 'A declined proposal has to say why.', 'reason_required');

  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const current = await client.query<Row>(`select ${COLUMNS} from crm.commercial_proposals
      where id = $1 and workspace_id = $2 for update`, [id, user.uid]);
    const row = current.rows[0];
    if (!row) {
      await client.query('rollback');
      return fail(404, 'No such proposal.', 'not_found');
    }
    if (row.status !== 'issued') {
      await client.query('rollback');
      return fail(409, `This proposal is ${row.status}; only an issued proposal is decided.`, 'not_issued');
    }
    const updated = await client.query<Row>(
      `update crm.commercial_proposals
          set status = $3, decision_reason = $4, decided_at = now(), updated_at = now()
        where id = $1 and workspace_id = $2 and status = 'issued'
        returning ${COLUMNS}`,
      [id, user.uid, decision, reason],
    );
    const decided = updated.rows[0];
    if (!decided) {
      await client.query('rollback');
      return fail(409, 'The proposal changed while it was being decided.', 'conflict');
    }
    await recordAudit(client, user, id, `commercial_proposal_${decision}`, { status: 'issued' },
      { status: decision, reason }, ['status', 'decision_reason']);
    await client.query('commit');
    return { status: 200, body: { proposal: toProposal(decided) } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** A new draft of an existing proposal, one version on, pointing at the one it replaces. */
export async function commercialProposalRevise(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const id = text(payload.id, 80);
  if (!id) return fail(400, 'Which proposal?', 'no_id');
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const current = await client.query<Row>(`select ${COLUMNS} from crm.commercial_proposals
      where id = $1 and workspace_id = $2 for update`, [id, user.uid]);
    const row = current.rows[0];
    if (!row) {
      await client.query('rollback');
      return fail(404, 'No such proposal.', 'not_found');
    }
    if (row.status === 'draft' || row.status === 'superseded') {
      await client.query('rollback');
      return fail(409, `This proposal is ${row.status}; there is nothing to revise.`, 'not_revisable');
    }
    const newId = randomUUID();
    const created = await client.query<Row>(
      `insert into crm.commercial_proposals
         (id, workspace_id, client_name, company_id, tier_id, addon_ids, extra_pages, currency, language,
          discount_kind, discount_value, discount_reason, discount_actor, subtotal_egp, discount_egp,
          total_egp, monthly_egp, yearly_egp, validity_days, quote, version, supersedes_id, created_by)
       select $1, workspace_id, client_name, company_id, tier_id, addon_ids, extra_pages, currency, language,
          discount_kind, discount_value, discount_reason, discount_actor, subtotal_egp, discount_egp,
          total_egp, monthly_egp, yearly_egp, validity_days, quote, version + 1, id, $3
         from crm.commercial_proposals where id = $2 and workspace_id = $4
       returning ${COLUMNS}`,
      [newId, id, user.uid, user.uid],
    );
    const draft = created.rows[0];
    if (!draft) {
      await client.query('rollback');
      return fail(409, 'The proposal could not be revised.', 'conflict');
    }
    await recordAudit(client, user, newId, 'commercial_proposal_revise', { revisedFrom: id },
      { status: 'draft', version: draft.version }, ['version', 'supersedes_id']);
    await client.query('commit');
    return { status: 200, body: { proposal: toProposal(draft) } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** The one entry point the dispatcher calls, so the switch in db.ts names one handler per domain. */
export async function handleCommercialProposalAction(auth: AuthUser, action: string, payload: unknown): Promise<DbApiResult> {
  switch (action) {
    case 'commercial-proposals':
      return await commercialProposalsPage(auth, payload);
    case 'commercial-proposal-get':
      return await commercialProposalGet(auth, payload);
    case 'commercial-proposal-save':
      return await commercialProposalSave(auth, payload);
    case 'commercial-proposal-issue':
      return await commercialProposalIssue(auth, payload);
    case 'commercial-proposal-decide':
      return await commercialProposalDecide(auth, payload);
    case 'commercial-proposal-revise':
      return await commercialProposalRevise(auth, payload);
    default:
      return fail(404, 'Unknown proposal action.', 'unknown_action');
  }
}
