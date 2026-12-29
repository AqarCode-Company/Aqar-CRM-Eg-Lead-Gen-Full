import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { RecurringInvoice, RecurringInvoiceEntry } from '../../packages/contracts/src/contract-recurring.js';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { parsePiasters } from './proposalCollections.js';

const fail = (status: number, code: string, error: string): DbApiResult => ({ status, body: { code, error } });
type InvoiceRow = { id: string; version: number; period_index: number; period_start: string; period_end: string;
  amount_piasters: string; client_name: string; description: string };

export async function recurringInvoices(db: Pool | PoolClient, workspace: string, proposal: string): Promise<RecurringInvoice[]> {
  const { rows } = await db.query<InvoiceRow>(`select i.id, i.version, i.period_index, i.period_start::text, i.period_end::text,
      i.amount_piasters, i.client_name, i.description from crm.recurring_invoices i
    join crm.commercial_contracts c on c.workspace_id = i.workspace_id and c.id = i.contract_id
    where i.workspace_id = $1 and c.proposal_id = $2 order by i.period_start, i.id`, [workspace, proposal]);
  if (!rows.length) return [];
  const entries = await db.query<{ id: string; invoice_id: string; kind: RecurringInvoiceEntry['kind']; amount_piasters: string; reference: string }>(
    `select id, invoice_id, kind, amount_piasters, reference from crm.recurring_invoice_entries
      where workspace_id = $1 and invoice_id = any($2::text[]) order by recorded_at, id`, [workspace, rows.map(r => r.id)]);
  return rows.map(r => {
    const history = entries.rows.filter(e => e.invoice_id === r.id).map(e => ({ id: e.id, kind: e.kind,
      amountPiasters: Number(e.amount_piasters), reference: e.reference }));
    return { id: r.id, version: r.version, periodIndex: r.period_index, periodStart: r.period_start, periodEnd: r.period_end,
      amountPiasters: Number(r.amount_piasters), clientName: r.client_name, description: r.description, entries: history,
      netPiasters: history.reduce((sum, e) => sum + (e.kind === 'collection' ? e.amountPiasters : -e.amountPiasters), 0) };
  });
}

/** Issue a due, complete period or record an externally confirmed payment against its invoice. */
export async function writeRecurringInvoice(user: AuthUser, input: Record<string, unknown>): Promise<DbApiResult> {
  const proposal = typeof input.proposalId === 'string' ? input.proposalId : '';
  const operation = input.operation;
  if (!proposal || (operation !== 'issue' && operation !== 'entry')) return fail(400, 'invalid_invoice', 'Provide a proposal and operation.');
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const locked = await client.query<{ id: string; current_version: number; client_name: string }>(`
      select c.id, c.current_version, p.client_name from crm.commercial_contracts c join crm.commercial_proposals p
        on p.workspace_id = c.workspace_id and p.id = c.proposal_id
      where c.workspace_id = $1 and c.proposal_id = $2 and c.status = 'active' and p.status = 'accepted' and p.currency = 'EGP'
      for update of p, c`, [user.uid, proposal]);
    const contract = locked.rows[0];
    if (!contract) { await client.query('rollback'); return fail(404, 'contract_not_found', 'No active EGP contract.'); }
    if (operation === 'issue') {
      const { version, periodIndex } = input;
      if (!Number.isInteger(version) || !Number.isInteger(periodIndex) || Number(periodIndex) < 0 || Number(periodIndex) > 1200 || version !== contract.current_version) {
        await client.query('rollback'); return fail(409, 'stale_period', 'Reload the current contract and period.');
      }
      const prior = await client.query<{ id: string }>(`select id from crm.recurring_invoices where workspace_id=$1 and contract_id=$2
        and version=$3 and period_index=$4`, [user.uid, contract.id, version, periodIndex]);
      if (!prior.rows.length) {
        const next = await client.query<{ next_index: number }>(`select coalesce(max(period_index)+1,0)::int as next_index
          from crm.recurring_invoices where workspace_id=$1 and contract_id=$2 and version=$3`, [user.uid, contract.id, version]);
        if (next.rows[0]?.next_index !== periodIndex) { await client.query('rollback'); return fail(409, 'period_out_of_order', 'Issue periods in order.'); }
        const source = await client.query<{ start: string; finish: string; valid: boolean; due: boolean; amount_piasters: string; service_description: string }>(`
          select (r.starts_on + make_interval(months => $4::int * case when r.cadence='yearly' then 12 else 1 end))::date::text as start,
            (r.starts_on + make_interval(months => ($4::int+1) * case when r.cadence='yearly' then 12 else 1 end))::date::text as finish,
            (r.ends_on is null or (r.starts_on + make_interval(months => ($4::int+1) * case when r.cadence='yearly' then 12 else 1 end))::date <= r.ends_on) as valid,
            (r.starts_on + make_interval(months => $4::int * case when r.cadence='yearly' then 12 else 1 end))::date <=
              (now() at time zone coalesce((select name from pg_timezone_names where name=w.timezone),'UTC'))::date as due,
            r.amount_piasters, r.service_description from crm.contract_recurring_terms r join crm.workspaces w on w.id=r.workspace_id
          where r.workspace_id=$1 and r.contract_id=$2 and r.version=$3`, [user.uid,contract.id,version,periodIndex]);
        const period = source.rows[0];
        if (!period || !period.valid || !period.due) { await client.query('rollback'); return fail(409, 'period_unavailable', 'No complete due period is available.'); }
        const overlap = await client.query(`select 1 from crm.recurring_invoices where workspace_id=$1 and contract_id=$2
          and period_start < $4::date and period_end > $3::date`, [user.uid,contract.id,period.start,period.finish]);
        if (overlap.rowCount) { await client.query('rollback'); return fail(409, 'period_overlap', 'A prior contract version already billed this period.'); }
        await client.query(`insert into crm.recurring_invoices
          (workspace_id,id,contract_id,version,period_index,period_start,period_end,amount_piasters,client_name,description,recorded_by)
          values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [user.uid,randomUUID(),contract.id,version,periodIndex,period.start,period.finish,period.amount_piasters,contract.client_name,period.service_description,user.uid]);
      }
    } else {
      const invoice = typeof input.invoiceId === 'string' ? input.invoiceId : '';
      const reference = typeof input.reference === 'string' ? input.reference.trim() : '';
      const amount = parsePiasters(input.amount), kind = input.kind;
      if (!invoice || !reference || reference.length > 120 || amount === null || (kind !== 'collection' && kind !== 'refund')) {
        await client.query('rollback'); return fail(400, 'invalid_entry', 'Provide an invoice, amount, kind and reference.');
      }
      const found = await client.query<{ amount_piasters: string }>(`select amount_piasters from crm.recurring_invoices
        where workspace_id=$1 and contract_id=$2 and id=$3 for update`, [user.uid,contract.id,invoice]);
      if (!found.rows[0]) { await client.query('rollback'); return fail(404, 'invoice_not_found', 'No such recurring invoice.'); }
      const prior = await client.query<{ invoice_id: string; kind: string; amount_piasters: string }>(
        'select invoice_id,kind,amount_piasters from crm.recurring_invoice_entries where workspace_id=$1 and reference=$2', [user.uid,reference]);
      if (prior.rows[0]) {
        if (prior.rows[0].invoice_id !== invoice || prior.rows[0].kind !== kind || Number(prior.rows[0].amount_piasters) !== amount) {
          await client.query('rollback'); return fail(409, 'reference_used', 'That reference is already recorded.');
        }
      } else {
        const balance = await client.query<{ net: string }>(`select coalesce(sum(case when kind='collection' then amount_piasters else -amount_piasters end),0)::text as net
          from crm.recurring_invoice_entries where workspace_id=$1 and invoice_id=$2`, [user.uid,invoice]);
        const net = Number(balance.rows[0]?.net ?? 0);
        if ((kind === 'collection' && net + amount > Number(found.rows[0].amount_piasters)) || (kind === 'refund' && amount > net)) {
          await client.query('rollback'); return fail(409, 'amount_exceeds_balance', 'Amount exceeds the invoice balance.');
        }
        await client.query(`insert into crm.recurring_invoice_entries (workspace_id,id,invoice_id,kind,amount_piasters,reference,recorded_by)
          values ($1,$2,$3,$4,$5,$6,$7)`, [user.uid,randomUUID(),invoice,kind,amount,reference,user.uid]);
      }
    }
    const invoices = await recurringInvoices(client, user.uid, proposal);
    await client.query('commit');
    return { status: 200, body: { invoices } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    if ((error as { code?: string }).code === '23505') return fail(409, 'reference_used', 'This reference is already recorded.');
    throw error;
  } finally { client.release(); }
}
