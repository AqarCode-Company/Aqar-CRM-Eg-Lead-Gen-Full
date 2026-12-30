import type { Pool, PoolClient } from 'pg';
import { allocateInstallments, type ProposalInstallment } from '../../packages/contracts/src/proposal-installments.js';

type Queryable = Pick<Pool | PoolClient, 'query'>;

/** Combine the pre-allocation opening balance with the immutable allocation ledger. */
export async function proposalInstallments(db: Queryable, workspace: string, proposal: string): Promise<ProposalInstallment[]> {
  const { rows } = await db.query<{ position: number; due_date: string; amount_piasters: string; opening: string; allocated: string }>(`
    with opening as (
      select coalesce(sum(case when e.kind = 'collection' then e.amount_piasters else -e.amount_piasters end),0) as amount
        from crm.proposal_collection_entries e where e.workspace_id = $1 and e.proposal_id = $2 and e.invoice_id is null
         and not exists (select 1 from crm.proposal_installment_allocations a where a.workspace_id = e.workspace_id
           and a.proposal_id = e.proposal_id and a.entry_id = e.id)
    ), applied as (
      select a.position, sum(case when e.kind = 'collection' then a.amount_piasters else -a.amount_piasters end) as amount
        from crm.proposal_installment_allocations a join crm.proposal_collection_entries e
          on e.workspace_id = a.workspace_id and e.proposal_id = a.proposal_id and e.id = a.entry_id
       where a.workspace_id = $1 and a.proposal_id = $2 group by a.position
    )
    select t.position, t.due_date::text, t.amount_piasters, o.amount::text as opening, coalesce(a.amount,0)::text as allocated
      from crm.proposal_installments t cross join opening o left join applied a on a.position = t.position
     where t.workspace_id = $1 and t.proposal_id = $2 order by t.position`, [workspace, proposal]);
  const opening = allocateInstallments(rows.map((r) => ({ position: r.position, dueDate: r.due_date, amountPiasters: Number(r.amount_piasters) })), Number(rows[0]?.opening ?? 0));
  return opening.map((term, index) => {
    const allocatedPiasters = term.allocatedPiasters + Number(rows[index].allocated);
    return { ...term, allocatedPiasters, outstandingPiasters: term.amountPiasters - allocatedPiasters };
  });
}
