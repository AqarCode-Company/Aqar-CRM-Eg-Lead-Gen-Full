import type { RecurringCadence, RecurringRevenue, RecurringTerms } from '../../packages/contracts/src/contract-recurring.js';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { validRenewalDate } from './contractRenewals.js';

const fail = (status: number, code: string, error: string): DbApiResult => ({ status, body: { code, error } });
const text = (value: unknown, max: number) => typeof value === 'string' && value.trim().length <= max ? value.trim() : '';
type Row = { version: number; cadence: RecurringCadence; amount_piasters: string; starts_on: string; ends_on: string | null;
  service_description: string; acceptance_reference: string };
const terms = (r: Row): RecurringTerms => ({ version: r.version, cadence: r.cadence, amountPiasters: Number(r.amount_piasters),
  startsOn: r.starts_on, endsOn: r.ends_on, description: r.service_description, reference: r.acceptance_reference });
const columns = 'r.version, r.cadence, r.amount_piasters, r.starts_on::text, r.ends_on::text, r.service_description, r.acceptance_reference';

export async function readRecurringTerms(workspace: string, proposal: string): Promise<RecurringTerms | null> {
  const result = await getDbPool().query<Row>(`select ${columns} from crm.commercial_contracts c
    join crm.contract_recurring_terms r on r.workspace_id = c.workspace_id and r.contract_id = c.id and r.version = c.current_version
    where c.workspace_id = $1 and c.proposal_id = $2 and c.status = 'active'`, [workspace, proposal]);
  return result.rows[0] ? terms(result.rows[0]) : null;
}

/** Scheduled run rate, not collected revenue. End dates are exclusive. */
export async function recurringRevenue(workspace: string): Promise<RecurringRevenue[]> {
  const result = await getDbPool().query<Row & { proposal_id: string; client_name: string }>(`
    with today as (select (now() at time zone coalesce((select name from pg_timezone_names where name = w.timezone), 'UTC'))::date as date
      from crm.workspaces w where w.id = $1)
    select ${columns}, p.id as proposal_id, p.client_name from crm.commercial_contracts c
    join crm.contract_recurring_terms r on r.workspace_id = c.workspace_id and r.contract_id = c.id and r.version = c.current_version
    join crm.commercial_proposals p on p.workspace_id = c.workspace_id and p.id = c.proposal_id cross join today
    where c.workspace_id = $1 and c.status = 'active' and p.status = 'accepted' and p.currency = 'EGP'
      and r.starts_on <= today.date and (r.ends_on is null or r.ends_on > today.date)
    order by p.client_name, p.id`, [workspace]);
  return result.rows.map(r => ({ proposalId: r.proposal_id, clientName: r.client_name, terms: terms(r),
    monthlyPiasters: Math.round(Number(r.amount_piasters) / (r.cadence === 'yearly' ? 12 : 1)) }));
}

export async function saveRecurringTerms(user: AuthUser, input: Record<string, unknown>): Promise<DbApiResult> {
  const proposal = text(input.proposalId, 80), cadence = input.cadence, version = input.version;
  const description = text(input.description, 2000), reference = text(input.reference, 120), raw = text(input.amount, 13);
  const startsOn = input.startsOn, endsOn = input.endsOn === '' || input.endsOn == null ? null : input.endsOn;
  if (!proposal || !Number.isInteger(version) || Number(version) < 1 || (cadence !== 'monthly' && cadence !== 'yearly') ||
      !description || !reference || !/^\d{1,10}(\.\d{1,2})?$/.test(raw) || !validRenewalDate(startsOn) ||
      (endsOn !== null && (!validRenewalDate(endsOn) || endsOn <= startsOn)))
    return fail(400, 'invalid_recurring', 'Provide valid agreed recurring terms and dates.');
  const [whole = '0', fraction = ''] = raw.split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (amount < 1 || amount > 999999999999) return fail(400, 'invalid_recurring', 'Provide a positive EGP amount.');
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const found = await client.query<{ id: string; current_version: number }>(`
      select c.id, c.current_version from crm.commercial_contracts c join crm.commercial_proposals p
        on p.workspace_id = c.workspace_id and p.id = c.proposal_id
      where c.workspace_id = $1 and c.proposal_id = $2 and c.status = 'active' and p.status = 'accepted' and p.currency = 'EGP'
      for update of p, c`, [user.uid, proposal]);
    const contract = found.rows[0];
    if (!contract) { await client.query('rollback'); return fail(404, 'contract_not_found', 'No active EGP contract.'); }
    if (contract.current_version !== version) { await client.query('rollback'); return fail(409, 'stale_version', 'Reload the current contract version.'); }
    const inserted = await client.query(`insert into crm.contract_recurring_terms
      (workspace_id, contract_id, version, cadence, amount_piasters, starts_on, ends_on, service_description, acceptance_reference, recorded_by)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict do nothing returning version`,
    [user.uid, contract.id, version, cadence, amount, startsOn, endsOn, description, reference, user.uid]);
    if (!inserted.rowCount) { await client.query('rollback'); return fail(409, 'terms_exist', 'Record changes in a new agreed contract version.'); }
    await client.query('commit');
    return { status: 200, body: { recurring: { version, cadence, amountPiasters: amount, startsOn, endsOn, description, reference } } };
  } catch (error) { await client.query('rollback').catch(() => undefined); throw error; }
  finally { client.release(); }
}
