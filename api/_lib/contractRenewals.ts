import type { RenewalDate, RenewalRecommendation } from '../../packages/contracts/src/contract-renewal.js';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';

const fail = (status: number, code: string, error: string): DbApiResult => ({ status, body: { code, error } });
export function validRenewalDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '0001-01-01') return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export async function readRenewalDate(workspace: string, proposal: string): Promise<RenewalDate | null> {
  const { rows } = await getDbPool().query<{ version: number; date: string; lead_days: number }>(`
    select r.version, r.renewal_date::text as date, r.lead_days from crm.commercial_contracts c
      join crm.contract_renewal_dates r on r.workspace_id = c.workspace_id and r.contract_id = c.id and r.version = c.current_version
     where c.workspace_id = $1 and c.proposal_id = $2`, [workspace, proposal]);
  return rows[0] ? { version: rows[0].version, date: rows[0].date, leadDays: rows[0].lead_days } : null;
}

/** Recommendations use the current agreed version and the workspace's local calendar date. */
export async function renewalRecommendations(workspace: string): Promise<RenewalRecommendation[]> {
  const { rows } = await getDbPool().query<{ proposal_id: string; reference: string | null; client_name: string; version: number;
    date: string; lead_days: number; days_remaining: number }>(`
    with today as (
      select (now() at time zone coalesce((select name from pg_timezone_names where name = w.timezone), 'UTC'))::date as date
        from crm.workspaces w where w.id = $1
    )
    select p.id as proposal_id, p.reference, p.client_name, r.version, r.renewal_date::text as date, r.lead_days,
      r.renewal_date - today.date as days_remaining
      from crm.commercial_contracts c join crm.contract_renewal_dates r
        on r.workspace_id = c.workspace_id and r.contract_id = c.id and r.version = c.current_version
      join crm.commercial_proposals p on p.workspace_id = c.workspace_id and p.id = c.proposal_id cross join today
     where c.workspace_id = $1 and c.status = 'active' and p.status = 'accepted'
       and r.renewal_date - today.date <= r.lead_days order by r.renewal_date, p.id limit 100`, [workspace]);
  return rows.map((r) => ({ proposalId: r.proposal_id, proposalReference: r.reference, clientName: r.client_name,
    version: r.version, date: r.date, leadDays: r.lead_days, daysRemaining: r.days_remaining }));
}

export async function saveRenewalDate(user: AuthUser, input: Record<string, unknown>): Promise<DbApiResult> {
  const proposal = typeof input.proposalId === 'string' ? input.proposalId : '';
  const { version, date, leadDays } = input;
  if (!proposal || !Number.isInteger(version) || Number(version) < 1 || !validRenewalDate(date) ||
      !Number.isInteger(leadDays) || Number(leadDays) < 1 || Number(leadDays) > 180)
    return fail(400, 'invalid_renewal', 'Provide a contract version, date and lead time of 1–180 days.');
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const found = await client.query<{ id: string; current_version: number }>(`
      select c.id, c.current_version from crm.commercial_contracts c join crm.commercial_proposals p
        on p.workspace_id = c.workspace_id and p.id = c.proposal_id
       where c.workspace_id = $1 and c.proposal_id = $2 and c.status = 'active' and p.status = 'accepted' for update of c`, [user.uid, proposal]);
    const contract = found.rows[0];
    if (!contract) { await client.query('rollback'); return fail(404, 'contract_not_found', 'No active contract for this proposal.'); }
    if (contract.current_version !== version) { await client.query('rollback'); return fail(409, 'stale_version', 'Reload the current contract version.'); }
    await client.query(`insert into crm.contract_renewal_dates (workspace_id, contract_id, version, renewal_date, lead_days, updated_by)
      values ($1,$2,$3,$4,$5,$6) on conflict (workspace_id, contract_id, version) do update
      set renewal_date = excluded.renewal_date, lead_days = excluded.lead_days, updated_by = excluded.updated_by, updated_at = now()`,
    [user.uid, contract.id, version, date, leadDays, user.uid]);
    await client.query('commit');
    return { status: 200, body: { renewal: { version, date, leadDays } } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally { client.release(); }
}
