import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { PartnerBalance, PartnerSettlement, PartnerSettlementLedger } from '../../packages/contracts/src/partner-settlement.js';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { parsePiasters } from './proposalCollections.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

type Queryable = Pick<Pool | PoolClient, 'query'>;
type SettlementRow = { id: string; partner_id: string; partner_name: string; request_reference: string; amount_piasters: string;
  status: PartnerSettlement['status']; requested_at: Date; reviewed_at: Date | null; payment_reference: string | null; paid_at: Date | null };
const columns = 'id, partner_id, partner_name, request_reference, amount_piasters, status, requested_at, reviewed_at, payment_reference, paid_at';
const toSettlement = (r: SettlementRow): PartnerSettlement => ({ id: r.id, partnerId: r.partner_id, partnerName: r.partner_name,
  requestReference: r.request_reference, amountPiasters: Number(r.amount_piasters), status: r.status,
  requestedAt: r.requested_at.toISOString(), reviewedAt: r.reviewed_at?.toISOString() ?? null,
  paymentReference: r.payment_reference, paidAt: r.paid_at?.toISOString() ?? null });
const fail = (status: number, code: string, error: string): DbApiResult => ({ status, body: { code, error } });

/** Round once per proposal, matching the collection summary. Refunds reduce earned commission. */
async function balances(db: Queryable, workspace: string, partner: string | null = null): Promise<PartnerBalance[]> {
  const { rows } = await db.query<{ id: string; name: string; earned: string; reserved: string; paid: string }>(`
    with net as (
      select proposal_id, sum(case when kind = 'collection' then amount_piasters else -amount_piasters end) as amount
        from crm.proposal_collection_entries where workspace_id = $1 group by proposal_id
    ), earned as (
      select a.partner_id, sum(round(coalesce(n.amount, 0) * a.commission_bps / 10000)) as amount
        from crm.proposal_partner_attributions a left join net n on n.proposal_id = a.proposal_id
       where a.workspace_id = $1 group by a.partner_id
    ), settled as (
      select partner_id, sum(amount_piasters) filter (where status in ('pending','approved')) as reserved,
             sum(amount_piasters) filter (where status = 'paid') as paid
        from crm.partner_settlements where workspace_id = $1 group by partner_id
    )
    select p.id, p.name, coalesce(e.amount,0)::text as earned, coalesce(s.reserved,0)::text as reserved,
           coalesce(s.paid,0)::text as paid from crm.commercial_partners p
      left join earned e on e.partner_id = p.id left join settled s on s.partner_id = p.id
     where p.workspace_id = $1 and ($2::text is null or p.id = $2) order by p.name, p.id`, [workspace, partner]);
  return rows.map((r) => ({ partnerId: r.id, name: r.name, earnedPiasters: Number(r.earned),
    reservedPiasters: Number(r.reserved), paidPiasters: Number(r.paid),
    availablePiasters: Number(r.earned) - Number(r.reserved) - Number(r.paid) }));
}

export async function partnerSettlementLedger(workspace: string): Promise<PartnerSettlementLedger> {
  const db = getDbPool();
  const [summary, entries] = await Promise.all([balances(db, workspace), db.query<SettlementRow>(
    `select ${columns} from crm.partner_settlements where workspace_id = $1 order by requested_at desc, id`, [workspace])]);
  return { balances: summary, settlements: entries.rows.map(toSettlement) };
}

/** Reserve, review or record an externally confirmed payment. No funds are transferred. */
export async function writePartnerSettlement(user: AuthUser, input: Record<string, unknown>): Promise<DbApiResult> {
  const guard = await assertWritableWorkspace(user.uid);
  if (guard) return guard;
  const partner = typeof input.partnerId === 'string' ? input.partnerId : '';
  const operation = input.operation;
  const id = typeof input.id === 'string' ? input.id : '';
  const requestRef = typeof input.requestReference === 'string' ? input.requestReference.trim() : '';
  const paymentRef = typeof input.paymentReference === 'string' ? input.paymentReference.trim() : '';
  const amount = parsePiasters(input.amount);
  if (!partner || typeof operation !== 'string' || !['request','approve','reject','pay'].includes(operation) ||
      (operation === 'request' ? !amount || !requestRef || requestRef.length > 120 : !id) ||
      (operation === 'pay' && (!paymentRef || paymentRef.length > 120)))
    return fail(400, 'invalid_settlement', 'Provide a valid partner, operation and reference.');
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    // Collection writes take this same lock before changing earned commission.
    const owner = await client.query('select 1 from crm.commercial_partners where workspace_id = $1 and id = $2 for update', [user.uid, partner]);
    if (!owner.rowCount) { await client.query('rollback'); return fail(404, 'partner_not_found', 'No such partner.'); }
    const balance = (await balances(client, user.uid, partner))[0];
    if (operation === 'request') {
      const prior = await client.query<SettlementRow>(`select ${columns} from crm.partner_settlements where workspace_id = $1 and request_reference = $2`, [user.uid, requestRef]);
      if (prior.rows[0]) {
        const same = prior.rows[0].partner_id === partner && Number(prior.rows[0].amount_piasters) === amount;
        await client.query('rollback');
        return same ? { status: 200, body: { settlement: toSettlement(prior.rows[0]) } } : fail(409, 'reference_used', 'Request reference already used.');
      }
      if (!balance || amount === null || amount > balance.availablePiasters) {
        await client.query('rollback'); return fail(409, 'insufficient_commission', 'Insufficient available commission.');
      }
      const created = await client.query<SettlementRow>(`insert into crm.partner_settlements
        (workspace_id,id,partner_id,partner_name,request_reference,amount_piasters,status,requested_by)
        values ($1,$2,$3,$4,$5,$6,'pending',$7) returning ${columns}`, [user.uid, randomUUID(), partner, balance.name, requestRef, amount, user.uid]);
      await client.query('commit'); return { status: 200, body: { settlement: toSettlement(created.rows[0]) } };
    }
    const found = await client.query<SettlementRow>(`select ${columns} from crm.partner_settlements where workspace_id = $1 and partner_id = $2 and id = $3`, [user.uid, partner, id]);
    const row = found.rows[0];
    if (!row) { await client.query('rollback'); return fail(404, 'settlement_not_found', 'No such settlement.'); }
    const target = operation === 'approve' ? 'approved' : operation === 'reject' ? 'rejected' : 'paid';
    if (row.status === target && (target !== 'paid' || row.payment_reference === paymentRef)) {
      await client.query('rollback'); return { status: 200, body: { settlement: toSettlement(row) } };
    }
    if ((target === 'approved' && row.status !== 'pending') || (target === 'rejected' && !['pending','approved'].includes(row.status)) ||
        (target === 'paid' && row.status !== 'approved')) {
      await client.query('rollback'); return fail(409, 'invalid_transition', 'This settlement cannot make that transition.');
    }
    // A payment is an externally confirmed fact, even if a later refund created a deficit.
    if (target === 'approved' && (!balance || balance.availablePiasters < 0)) {
      await client.query('rollback'); return fail(409, 'insufficient_commission', 'Refunds have reduced the available commission.');
    }
    const updated = await client.query<SettlementRow>(target === 'paid'
      ? `update crm.partner_settlements set status = 'paid', payment_reference = $4, paid_by = $5, paid_at = now()
          where workspace_id = $1 and partner_id = $2 and id = $3 returning ${columns}`
      : `update crm.partner_settlements set status = $4, reviewed_by = $5, reviewed_at = now()
          where workspace_id = $1 and partner_id = $2 and id = $3 returning ${columns}`,
      [user.uid, partner, id, target === 'paid' ? paymentRef : target, user.uid]);
    await client.query('commit'); return { status: 200, body: { settlement: toSettlement(updated.rows[0]) } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    if ((error as { code?: string }).code === '23505') return fail(409, 'reference_used', 'This reference is already recorded.');
    throw error;
  } finally { client.release(); }
}
