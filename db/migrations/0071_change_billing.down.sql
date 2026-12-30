-- Disposable databases only. Removing this migration discards change billing links.
alter table crm.proposal_collection_entries drop constraint if exists proposal_collection_invoice_fk;
alter table crm.proposal_collection_entries drop column if exists invoice_id;
delete from crm.commercial_documents where invoice_id in
  (select id from crm.commercial_documents where change_request_id is not null);
delete from crm.commercial_documents where change_request_id is not null;
drop index if exists crm.commercial_documents_proposal_invoice_uidx;
drop index if exists crm.commercial_documents_change_uidx;
alter table crm.commercial_documents drop constraint if exists commercial_documents_change_kind_ck;
alter table crm.commercial_documents drop constraint if exists commercial_documents_change_fk;
alter table crm.commercial_documents drop column if exists change_request_id;
create unique index commercial_documents_proposal_invoice_uidx
  on crm.commercial_documents(workspace_id, proposal_id) where kind = 'invoice';
