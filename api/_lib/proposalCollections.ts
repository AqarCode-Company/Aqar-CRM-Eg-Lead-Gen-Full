import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { proposalInstallments } from './proposalAllocation.js';
import { allocateInstallmentEntry, type InstallmentAllocation } from '../../packages/contracts/src/proposal-installments.js';

export type CollectionSummary = {
  collectedPiasters: number;
  refundedPiasters: number;
  netPiasters: number;
  commissionPiasters: number | null;
};
export type CollectionEntry = {
  id: string; kind: 'collection' | 'refund'; amountPiasters: number; reference: string; recordedAt: string;
  invoiceId?: string | null; installmentPosition?: number | null; allocations?: InstallmentAllocation[];
};

/** Parse an EGP amount without floating-point rounding. */
export function parsePiasters(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{1,10}(\.\d{1,2})?$/.test(value.trim())) return null;
  const [whole, fraction = ''] = value.trim().split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return amount > 0 && amount <= 999999999999 ? amount : null;
}

export function commissionPiasters(net: number, bps: number | null): number | null {
  if (bps === null) return null;
  return Number((BigInt(net) * BigInt(bps) + 5000n) / 10000n);
}

type Queryable = Pick<Pool | PoolClient, 'query'>;
type SummaryRow = { proposal_id: string; collected: string; refunded: string; commission_bps: number | null };

export async function collectionSummaries(db: Queryable, workspace: string, ids: string[]): Promise<Map<string, CollectionSummary>> {
  if (!ids.length) return new Map();
  const { rows } = await db.query<SummaryRow>(
    `select p.id as proposal_id, coalesce(sum(e.amount_piasters) filter (where e.kind = 'collection'), 0)::text as collected,
            coalesce(sum(e.amount_piasters) filter (where e.kind = 'refund'), 0)::text as refunded, a.commission_bps
       from crm.commercial_proposals p
       left join crm.proposal_collection_entries e on e.workspace_id = p.workspace_id and e.proposal_id = p.id
       left join crm.proposal_partner_attributions a on a.workspace_id = p.workspace_id and a.proposal_id = p.id
      where p.workspace_id = $1 and p.id = any($2::text[]) group by p.id, a.commission_bps`, [workspace, ids],
  );
  return new Map(rows.map((row) => {
    const collected = Number(row.collected), refunded = Number(row.refunded), net = collected - refunded;
    return [row.proposal_id, { collectedPiasters: collected, refundedPiasters: refunded, netPiasters: net,
      commissionPiasters: commissionPiasters(net, row.commission_bps) }];
  }));
}

export async function collectionEntries(workspace: string, proposal: string): Promise<CollectionEntry[]> {
  const { rows } = await getDbPool().query<{
    id: string; kind: 'collection' | 'refund'; amount_piasters: string; reference: string; recorded_at: Date; invoice_id: string | null; installment_position: number | null; allocations: InstallmentAllocation[];
  }>(
    `select e.id, e.kind, e.amount_piasters, e.reference, e.recorded_at, e.invoice_id, e.installment_position,
      coalesce((select jsonb_agg(jsonb_build_object('position', a.position, 'amountPiasters', a.amount_piasters) order by a.position)
        from crm.proposal_installment_allocations a where a.workspace_id = e.workspace_id and a.proposal_id = e.proposal_id and a.entry_id = e.id), '[]'::jsonb) as allocations
      from crm.proposal_collection_entries e where e.workspace_id = $1 and e.proposal_id = $2 order by e.recorded_at, e.id`, [workspace, proposal],
  );
  return rows.map((row) => ({ id: row.id, kind: row.kind, amountPiasters: Number(row.amount_piasters),
    reference: row.reference, recordedAt: row.recorded_at.toISOString(), invoiceId: row.invoice_id, installmentPosition: row.installment_position, allocations: row.allocations }));
}

const fail = (status: number, code: string, error: string): DbApiResult => ({ status, body: { code, error } });

/** Record an operator-confirmed allocation. This never initiates a payment or refund. */
export async function recordProposalCollection(user: AuthUser, input: Record<string, unknown>): Promise<DbApiResult> {
  const id = typeof input.proposalId === 'string' ? input.proposalId : '';
  const reference = typeof input.reference === 'string' ? input.reference.trim() : '';
  const kind = input.kind;
  const invoiceId = typeof input.invoiceId === 'string' && input.invoiceId ? input.invoiceId : null;
  const position = input.installmentPosition ?? null;
  const amount = parsePiasters(input.amount);
  if (!id || !reference || reference.length > 120 || (kind !== 'collection' && kind !== 'refund') || amount === null ||
      (position !== null && (typeof position !== 'number' || !Number.isInteger(position) || position < 1 || position > 24 || !!invoiceId))) {
    return fail(400, 'invalid_collection', 'A proposal, reference, kind and positive EGP amount are required.');
  }
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const proposal = await client.query<{ status: string; total_egp: string; currency: string }>(
      'select status, total_egp, currency from crm.commercial_proposals where workspace_id = $1 and id = $2 for update',
      [user.uid, id],
    );
    const row = proposal.rows[0];
    if (!row) { await client.query('rollback'); return fail(404, 'not_found', 'No such proposal.'); }
    const duplicate = await client.query<{ proposal_id: string; kind: string; amount_piasters: string; invoice_id: string | null; installment_position: number | null }>(
      'select proposal_id, kind, amount_piasters, invoice_id, installment_position from crm.proposal_collection_entries where workspace_id = $1 and reference = $2',
      [user.uid, reference],
    );
    const prior = duplicate.rows[0];
    if (prior) {
      const same = prior.proposal_id === id && prior.kind === kind && Number(prior.amount_piasters) === amount && prior.invoice_id === invoiceId && prior.installment_position === position;
      const summary = same ? (await collectionSummaries(client, user.uid, [id])).get(id) : null;
      await client.query('rollback');
      return same ? { status: 200, body: { collection: summary } } : fail(409, 'reference_used', 'That reference is already recorded.');
    }
    if (row.currency !== 'EGP' || (row.status !== 'accepted' && !(kind === 'refund' && row.status === 'superseded'))) {
      await client.query('rollback'); return fail(409, 'not_collectible', 'Only accepted EGP proposals can receive collections.');
    }
    // Serialize commission changes with partner settlement requests and approvals.
    await client.query(`select p.id from crm.commercial_partners p join crm.proposal_partner_attributions a
      on a.workspace_id = p.workspace_id and a.partner_id = p.id
      where a.workspace_id = $1 and a.proposal_id = $2 for update of p`, [user.uid, id]);
    let limit = Math.round(Number(row.total_egp) * 100);
    if (invoiceId) {
      const invoice = await client.query<{ snapshot: { amountPiasters: number } }>(
        `select snapshot from crm.commercial_documents where workspace_id = $1 and proposal_id = $2
          and id = $3 and kind = 'invoice' and change_request_id is not null`, [user.uid, id, invoiceId],
      );
      if (!invoice.rows[0]) { await client.query('rollback'); return fail(404, 'invoice_not_found', 'No such change invoice.'); }
      limit = invoice.rows[0].snapshot.amountPiasters;
    }
    const balance = await client.query<{ net: string }>(
      `select coalesce(sum(case when kind = 'collection' then amount_piasters else -amount_piasters end), 0)::text as net
        from crm.proposal_collection_entries where workspace_id = $1 and proposal_id = $2 and invoice_id is not distinct from $3`,
      [user.uid, id, invoiceId],
    );
    const net = Number(balance.rows[0].net);
    if ((kind === 'collection' && net + amount > limit) ||
      (kind === 'refund' && amount > net)) {
      await client.query('rollback'); return fail(409, 'amount_exceeds_balance', 'The amount exceeds the available balance.');
    }
    const terms = invoiceId ? [] : await proposalInstallments(client, user.uid, id);
    const allocations = terms.length ? allocateInstallmentEntry(terms, kind, amount, position) : null;
    if ((terms.length && !allocations) || (position !== null && !terms.length)) {
      await client.query('rollback'); return fail(409, 'installment_balance', 'The selected installment cannot accept this amount.');
    }
    const entryId = randomUUID();
    await client.query(
      `insert into crm.proposal_collection_entries
        (workspace_id, id, proposal_id, kind, amount_piasters, reference, recorded_by, invoice_id, installment_position) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [user.uid, entryId, id, kind, amount, reference, user.uid, invoiceId, position],
    );
    if (allocations) await client.query(`insert into crm.proposal_installment_allocations
      (workspace_id, proposal_id, entry_id, position, amount_piasters)
      select $1, $2, $3, position, amount from unnest($4::int[], $5::bigint[]) as a(position, amount)`,
    [user.uid, id, entryId, allocations.map((a) => a.position), allocations.map((a) => a.amountPiasters)]);
    const updated = (await collectionSummaries(client, user.uid, [id])).get(id);
    await client.query('commit');
    return { status: 200, body: { collection: updated } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    if ((error as { code?: string }).code === '23505') return fail(409, 'reference_used', 'That reference is already recorded.');
    throw error;
  } finally {
    client.release();
  }
}
