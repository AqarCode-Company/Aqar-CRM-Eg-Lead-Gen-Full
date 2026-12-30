-- Preserve explicit choices and the allocation of each new original-proposal entry.
-- Earlier entries remain unallocated and are projected oldest-first as an opening balance.
alter table crm.proposal_collection_entries add column installment_position integer;
alter table crm.proposal_collection_entries add constraint proposal_collection_installment_fk
  foreign key (workspace_id, proposal_id, installment_position)
  references crm.proposal_installments(workspace_id, proposal_id, position);
alter table crm.proposal_collection_entries add constraint proposal_collection_installment_invoice_ck
  check (installment_position is null or invoice_id is null);
create unique index proposal_collection_entry_proposal_uidx
  on crm.proposal_collection_entries(workspace_id, proposal_id, id);
create table crm.proposal_installment_allocations (
  workspace_id text not null,
  proposal_id text not null,
  entry_id text not null,
  position integer not null,
  amount_piasters bigint not null check (amount_piasters between 1 and 999999999999),
  primary key (workspace_id, proposal_id, entry_id, position),
  foreign key (workspace_id, proposal_id, entry_id)
    references crm.proposal_collection_entries(workspace_id, proposal_id, id) on delete cascade,
  foreign key (workspace_id, proposal_id, position)
    references crm.proposal_installments(workspace_id, proposal_id, position)
);

-- Reject older writers that omit allocations once a schedule exists. The new writer
-- inserts the entry and its allocations in the same transaction.
create function crm.check_installment_entry_allocation() returns trigger language plpgsql as $$
declare allocated bigint;
begin
  if new.invoice_id is not null or not exists (
    select 1 from crm.proposal_installments t where t.workspace_id = new.workspace_id and t.proposal_id = new.proposal_id
  ) then return null; end if;
  select coalesce(sum(a.amount_piasters), 0) into allocated from crm.proposal_installment_allocations a
    where a.workspace_id = new.workspace_id and a.proposal_id = new.proposal_id and a.entry_id = new.id
      and (new.installment_position is null or a.position = new.installment_position);
  if allocated <> new.amount_piasters then
    raise exception 'Scheduled collection entries require matching allocations' using errcode = '23514';
  end if;
  return null;
end $$;
create constraint trigger proposal_collection_allocation_check after insert on crm.proposal_collection_entries
  deferrable initially deferred for each row execute function crm.check_installment_entry_allocation();
