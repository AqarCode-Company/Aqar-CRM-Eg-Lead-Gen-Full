import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { ProjectCostEntry, ProjectCostLedger, ProjectProfitability } from '../../packages/contracts/src/project-profitability.js';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { commissionPiasters, parsePiasters } from './proposalCollections.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

type Queryable = Pick<Pool | PoolClient, 'query'>;
type CostRow = { id: string; kind: ProjectCostEntry['kind']; amount_piasters: string; reference: string;
  description: string; reverses_id: string | null; recorded_at: Date };
const toEntry = (row: CostRow): ProjectCostEntry => ({ id: row.id, kind: row.kind,
  amountPiasters: Number(row.amount_piasters), reference: row.reference, description: row.description,
  reversesId: row.reverses_id, recordedAt: row.recorded_at.toISOString() });
const fail = (status: number, code: string, error: string): DbApiResult => ({ status, body: { code, error } });

/** Revenue is attributed only when the opportunity identifies exactly one accepted proposal. */
export async function projectProfitability(db: Queryable, workspace: string, projectId: string): Promise<ProjectProfitability | null> {
  const { rows } = await db.query<{ cost: string; proposal_id: string | null; collected: string; recurring: string; bps: number | null }>(
    `select coalesce((select sum(case when kind = 'cost' then amount_piasters else -amount_piasters end)
         from crm.delivery_project_costs where workspace_id = p.workspace_id and project_id = p.id), 0)::text as cost,
       q.id as proposal_id,
       coalesce((select sum(case when kind = 'collection' then amount_piasters else -amount_piasters end)
         from crm.proposal_collection_entries where workspace_id = p.workspace_id and proposal_id = q.id), 0)::text as collected,
       coalesce((select sum(case when e.kind = 'collection' then e.amount_piasters else -e.amount_piasters end)
         from crm.recurring_invoice_entries e join crm.recurring_invoices i on i.workspace_id = e.workspace_id and i.id = e.invoice_id
         join crm.commercial_contracts c on c.workspace_id = i.workspace_id and c.id = i.contract_id
         where e.workspace_id = p.workspace_id and c.proposal_id = q.id), 0)::text as recurring,
       a.commission_bps as bps
     from crm.delivery_projects p
     left join lateral (
       select min(id) as id from crm.commercial_proposals
        where workspace_id = p.workspace_id and opportunity_id = p.opportunity_id and status = 'accepted' and currency = 'EGP'
       having count(*) = 1
     ) q on true
     left join crm.proposal_partner_attributions a on a.workspace_id = p.workspace_id and a.proposal_id = q.id
     where p.workspace_id = $1 and p.id = $2`, [workspace, projectId]);
  const row = rows[0];
  if (!row) return null;
  const cost = Number(row.cost), collected = Number(row.collected), recurring = Number(row.recurring);
  const commission = row.proposal_id ? commissionPiasters(collected, row.bps) : null;
  return { projectId, costPiasters: cost, proposalId: row.proposal_id,
    netCollectedPiasters: row.proposal_id ? collected : null, recurringCollectedPiasters: row.proposal_id ? recurring : null,
    commissionPiasters: commission, contributionPiasters: row.proposal_id ? collected + recurring - cost - (commission ?? 0) : null };
}

export async function proposalProfitability(workspace: string, proposalId: string): Promise<ProjectProfitability | null> {
  const db = getDbPool();
  const { rows } = await db.query<{ id: string }>(
    `select p.id from crm.delivery_projects p join crm.commercial_proposals q
       on q.workspace_id = p.workspace_id and q.opportunity_id = p.opportunity_id
      where p.workspace_id = $1 and q.id = $2 and q.status = 'accepted' and q.currency = 'EGP'`, [workspace, proposalId]);
  if (rows.length !== 1) return null;
  const report = await projectProfitability(db, workspace, rows[0].id);
  return report?.proposalId === proposalId ? report : null;
}

export async function projectCostLedger(db: Queryable, workspace: string, projectId: string): Promise<ProjectCostLedger | null> {
  const profitability = await projectProfitability(db, workspace, projectId);
  if (!profitability) return null;
  const { rows } = await db.query<CostRow>(
    `select id, kind, amount_piasters, reference, description, reverses_id, recorded_at
       from crm.delivery_project_costs where workspace_id = $1 and project_id = $2 order by recorded_at, id`, [workspace, projectId]);
  return { entries: rows.map(toEntry), profitability };
}

/** Append a confirmed cost or a full reversal. Never initiate a payment or rewrite an entry. */
export async function recordProjectCost(user: AuthUser, input: Record<string, unknown>): Promise<DbApiResult> {
  const guard = await assertWritableWorkspace(user.uid);
  if (guard) return guard;
  const project = typeof input.projectId === 'string' ? input.projectId : '';
  const reference = typeof input.reference === 'string' ? input.reference.trim() : '';
  const description = typeof input.description === 'string' ? input.description.trim() : '';
  const reverses = typeof input.reversesId === 'string' && input.reversesId ? input.reversesId : null;
  let amount = reverses ? null : parsePiasters(input.amount);
  if (!project || !reference || reference.length > 120 || !description || description.length > 500 || (!reverses && amount === null))
    return fail(400, 'invalid_cost', 'A project, reference, description and positive EGP amount or reversal are required.');
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const owned = await client.query('select 1 from crm.delivery_projects where workspace_id = $1 and id = $2 for update', [user.uid, project]);
    if (!owned.rowCount) { await client.query('rollback'); return fail(404, 'not_found', 'No such project.'); }
    if (reverses) {
      const original = await client.query<{ amount_piasters: string }>(
        `select amount_piasters from crm.delivery_project_costs where workspace_id = $1 and project_id = $2 and id = $3 and kind = 'cost'`,
        [user.uid, project, reverses]);
      if (!original.rows[0]) { await client.query('rollback'); return fail(404, 'cost_not_found', 'No such project cost.'); }
      amount = Number(original.rows[0].amount_piasters);
    }
    const prior = await client.query<CostRow>(
      `select id, kind, amount_piasters, reference, description, reverses_id, recorded_at
         from crm.delivery_project_costs where workspace_id = $1 and reference = $2`, [user.uid, reference]);
    if (prior.rows[0]) {
      const p = prior.rows[0];
      const same = Number(p.amount_piasters) === amount && p.reverses_id === reverses && p.description === description &&
        !!(await client.query('select 1 from crm.delivery_project_costs where workspace_id = $1 and project_id = $2 and id = $3', [user.uid, project, p.id])).rowCount;
      await client.query('rollback');
      return same ? { status: 200, body: { entry: toEntry(p) } } : fail(409, 'reference_used', 'That reference is already recorded.');
    }
    if (reverses && (await client.query('select 1 from crm.delivery_project_costs where workspace_id = $1 and reverses_id = $2', [user.uid, reverses])).rowCount) {
      await client.query('rollback'); return fail(409, 'already_reversed', 'This cost was already reversed.');
    }
    const inserted = await client.query<CostRow>(
      `insert into crm.delivery_project_costs (workspace_id, id, project_id, kind, amount_piasters, reference, description, reverses_id, recorded_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id, kind, amount_piasters, reference, description, reverses_id, recorded_at`,
      [user.uid, randomUUID(), project, reverses ? 'reversal' : 'cost', amount, reference, description, reverses, user.uid]);
    await client.query('commit');
    return { status: 200, body: { entry: toEntry(inserted.rows[0]) } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    if ((error as { code?: string }).code === '23505') return fail(409, 'reference_used', 'The reference or reversal already exists.');
    throw error;
  } finally { client.release(); }
}
