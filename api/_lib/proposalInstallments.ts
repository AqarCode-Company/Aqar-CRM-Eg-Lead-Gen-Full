import type { Pool, PoolClient } from 'pg';
import { allocateInstallments, type ProposalInstallment } from '../../packages/contracts/src/proposal-installments.js';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { parsePiasters } from './proposalCollections.js';

type Queryable = Pick<Pool | PoolClient, 'query'>;
type Term = { position: number; dueDate: string; amountPiasters: number };
const fail = (status: number, code: string, error: string): DbApiResult => ({ status, body: { code, error } });

export function parseInstallments(value: unknown): Term[] | null {
  if (!Array.isArray(value) || value.length < 2 || value.length > 24) return null;
  const terms: Term[] = [];
  for (const [index, item] of value.entries()) {
    if (!item || typeof item !== 'object') return null;
    const { dueDate, amount } = item as Record<string, unknown>;
    if (typeof dueDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return null;
    const date = new Date(`${dueDate}T00:00:00Z`);
    const piasters = parsePiasters(amount);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dueDate ||
        dueDate < '0001-01-01' || (terms.length > 0 && dueDate <= terms[terms.length - 1].dueDate) || piasters === null) return null;
    terms.push({ position: index + 1, dueDate, amountPiasters: piasters });
  }
  return terms;
}

export async function proposalInstallments(db: Queryable, workspace: string, proposal: string): Promise<ProposalInstallment[]> {
  const { rows } = await db.query<{ position: number; due_date: string; amount_piasters: string; net: string }>(`
    select t.position, t.due_date::text, t.amount_piasters,
      (select coalesce(sum(case when kind = 'collection' then amount_piasters else -amount_piasters end), 0)::text
         from crm.proposal_collection_entries e where e.workspace_id = $1 and e.proposal_id = $2 and e.invoice_id is null) as net
      from crm.proposal_installments t where t.workspace_id = $1 and t.proposal_id = $2 order by t.position`, [workspace, proposal]);
  return allocateInstallments(rows.map((r) => ({ position: r.position, dueDate: r.due_date, amountPiasters: Number(r.amount_piasters) })), Number(rows[0]?.net ?? 0));
}

/** Record agreed terms once, before any original-proposal collection. */
export async function saveProposalInstallments(user: AuthUser, input: Record<string, unknown>): Promise<DbApiResult> {
  const id = typeof input.proposalId === 'string' ? input.proposalId : '';
  const terms = parseInstallments(input.terms);
  if (!id || !terms) return fail(400, 'invalid_installments', 'Provide 2–24 positive installments with increasing valid dates.');
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const result = await client.query<{ status: string; currency: string; total_egp: string }>(
      'select status, currency, total_egp from crm.commercial_proposals where workspace_id = $1 and id = $2 for update', [user.uid, id]);
    const row = result.rows[0];
    if (!row) { await client.query('rollback'); return fail(404, 'not_found', 'No such proposal.'); }
    if (row.status !== 'accepted' || row.currency !== 'EGP') {
      await client.query('rollback'); return fail(409, 'not_eligible', 'Only accepted EGP proposals support installments.');
    }
    const existing = await proposalInstallments(client, user.uid, id);
    if (existing.length) {
      const same = existing.length === terms.length && existing.every((t, i) =>
        t.dueDate === terms[i].dueDate && t.amountPiasters === terms[i].amountPiasters);
      await client.query('rollback');
      return same ? { status: 200, body: { installments: existing } } : fail(409, 'terms_recorded', 'Agreed terms cannot be replaced.');
    }
    const entries = await client.query('select 1 from crm.proposal_collection_entries where workspace_id = $1 and proposal_id = $2 and invoice_id is null limit 1', [user.uid, id]);
    if (entries.rowCount || terms.reduce((sum, t) => sum + t.amountPiasters, 0) !== Math.round(Number(row.total_egp) * 100)) {
      await client.query('rollback'); return fail(409, 'terms_mismatch', 'Terms must equal the original total and precede collections.');
    }
    await client.query(`insert into crm.proposal_installments (workspace_id, proposal_id, position, due_date, amount_piasters, created_by)
      select $1, $2, position, due_date, amount, $3 from unnest($4::int[], $5::date[], $6::bigint[]) as t(position, due_date, amount)`,
    [user.uid, id, user.uid, terms.map((t) => t.position), terms.map((t) => t.dueDate), terms.map((t) => t.amountPiasters)]);
    const installments = await proposalInstallments(client, user.uid, id);
    await client.query('commit');
    return { status: 200, body: { installments } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally { client.release(); }
}
