/**
 * The link from a brief to the proposal it produced.
 *
 * docs/architecture/general-plan.md lists "Problem-to-Solution Mapping" as Application 03's first
 * capability. Migration 0040 gave the brief a problem and a proposed solution as text; migration
 * 0045 adds the one column that says which commercial proposal the brief became. This module reads
 * and writes that link, and nothing else: the brief itself stays in api/_lib/solutions.ts.
 *
 * The link is written in one statement that also writes its own audit row, in the shape
 * api/_lib/db.ts uses for its generic lifecycle writes. A link that a reader can set and no audit row
 * can explain is the failure the four requirement and risk actions shipped with, and it is not
 * repeated here.
 *
 * Every statement is scoped by the authenticated workspace (`user.uid`), which the API derives from
 * the verified Firebase token - never from the request body.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown, max = 4000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function fail(status: number, error: string, code?: string): DbApiResult {
  return { status, body: code ? { error, code } : { error } };
}

interface ProvenanceRow {
  brief_id: string;
  produced_proposal_id: string | null;
  reference: string | null;
  client_name: string | null;
  status: string | null;
  total_egp: string | null;
  updated_at: Date;
}

function toProvenance(row: ProvenanceRow) {
  return {
    briefId: row.brief_id,
    producedProposalId: row.produced_proposal_id,
    proposal: row.produced_proposal_id
      ? {
          id: row.produced_proposal_id,
          reference: row.reference,
          clientName: row.client_name,
          status: row.status,
          // numeric arrives as a string from pg; the screens format it, this does not re-round it.
          totalEgp: row.total_egp === null ? null : Number(row.total_egp),
        }
      : null,
    updatedAt: row.updated_at,
  };
}

/**
 * The brief and the proposal it produced, as one row.
 *
 * A left join, because a brief that produced nothing yet is the ordinary state of a new brief and
 * the screen has to say so rather than fail.
 */
const PROVENANCE_SELECT = `
  select b.id as brief_id,
         b.produced_proposal_id,
         p.reference,
         p.client_name,
         p.status,
         p.total_egp,
         b.updated_at
    from crm.solution_briefs b
    left join crm.commercial_proposals p
      on p.workspace_id = b.workspace_id
     and p.id = b.produced_proposal_id`;

export async function solutionBriefProvenance(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const briefId = text(asRecord(body).briefId, 80);
  if (!briefId) return fail(400, 'Which brief?', 'no_brief');
  const found = await getDbPool().query<ProvenanceRow>(
    `${PROVENANCE_SELECT} where b.id = $1 and b.workspace_id = $2`,
    [briefId, user.uid],
  );
  const row = found.rows[0];
  if (!row) return fail(404, 'No such brief.', 'not_found');
  return { status: 200, body: { provenance: toProvenance(row) } };
}

/**
 * Set or clear the proposal a brief produced.
 *
 * `proposalId` empty is how the link is cleared, and clearing is recorded like setting it: an
 * audit row that says what the brief pointed at before and that it points at nothing now.
 *
 * Two refusals happen before the write, because the database would answer both with a 500 and a
 * constraint name: a proposal from another workspace (the composite foreign key) and a proposal
 * another brief already produced (the unique index). The constraints stay as the backstop.
 */
export async function solutionBriefLinkProposal(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const briefId = text(payload.briefId, 80);
  if (!briefId) return fail(400, 'Which brief?', 'no_brief');
  const proposalId = text(payload.proposalId, 80);
  const pool = getDbPool();

  const brief = await pool.query<{ produced_proposal_id: string | null }>(
    'select produced_proposal_id from crm.solution_briefs where id = $1 and workspace_id = $2',
    [briefId, user.uid],
  );
  if (!brief.rows[0]) return fail(404, 'No such brief.', 'not_found');

  if (proposalId) {
    const proposal = await pool.query<{ id: string }>(
      'select id from crm.commercial_proposals where id = $1 and workspace_id = $2',
      [proposalId, user.uid],
    );
    if (!proposal.rows[0]) return fail(400, 'Unknown proposal.', 'unknown_proposal');
    const claimed = await pool.query<{ id: string }>(
      `select id from crm.solution_briefs
        where workspace_id = $1 and produced_proposal_id = $2 and id <> $3`,
      [user.uid, proposalId, briefId],
    );
    if (claimed.rows[0]) {
      return fail(409, 'Another brief already produced this proposal.', 'proposal_claimed');
    }
  }

  // One statement: the update and the audit row it owes. A data-modifying CTE that nothing selects
  // from still runs, so the audit row is written even though the response comes from `updated`.
  const written = await pool.query<{ brief_id: string; produced_proposal_id: string | null }>(
    `with previous as (
       select b.produced_proposal_id
         from crm.solution_briefs b
        where b.id = $1 and b.workspace_id = $2
     ), updated as (
       update crm.solution_briefs b
          set produced_proposal_id = $3, updated_at = now()
         from previous p
        where b.id = $1 and b.workspace_id = $2
        returning b.id, b.produced_proposal_id, p.produced_proposal_id as previous_proposal_id
     ), logged as (
       insert into crm.audit_logs
         (id, workspace_id, actor_type, actor_label, action, entity, entity_id,
          previous_values, new_values, changed_fields)
       select $4, $2, 'user', $5, 'solution_brief_link_proposal', 'solution_briefs', u.id,
              jsonb_build_object('producedProposalId', u.previous_proposal_id),
              jsonb_build_object('producedProposalId', u.produced_proposal_id),
              array['produced_proposal_id']
         from updated u
       returning id
     )
     select u.id as brief_id, u.produced_proposal_id from updated u`,
    [briefId, user.uid, proposalId || null, randomUUID(), user.email ?? user.uid],
  );
  const row = written.rows[0];
  if (!row) return fail(404, 'No such brief.', 'not_found');

  const provenance = await pool.query<ProvenanceRow>(
    `${PROVENANCE_SELECT} where b.id = $1 and b.workspace_id = $2`,
    [briefId, user.uid],
  );
  return {
    status: 200,
    body: { provenance: toProvenance(provenance.rows[0]), linked: row.produced_proposal_id !== null },
  };
}
