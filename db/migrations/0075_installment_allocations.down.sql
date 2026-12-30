-- Disposable databases only. Removes recorded allocation history and explicit choices.
drop trigger if exists proposal_collection_allocation_check on crm.proposal_collection_entries;
drop function if exists crm.check_installment_entry_allocation();
drop table if exists crm.proposal_installment_allocations;
alter table crm.proposal_collection_entries drop constraint if exists proposal_collection_installment_invoice_ck;
alter table crm.proposal_collection_entries drop constraint if exists proposal_collection_installment_fk;
alter table crm.proposal_collection_entries drop column if exists installment_position;
drop index if exists crm.proposal_collection_entry_proposal_uidx;
