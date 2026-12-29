-- Approved contract changes can be invoiced separately without rewriting the original invoice.
alter table crm.commercial_documents add column if not exists change_request_id text;
alter table crm.commercial_documents add constraint commercial_documents_change_fk
  foreign key (workspace_id, change_request_id) references crm.contract_change_requests(workspace_id, id);
alter table crm.commercial_documents add constraint commercial_documents_change_kind_ck
  check (change_request_id is null or (kind = 'invoice' and collection_entry_id is null));
create unique index if not exists commercial_documents_change_uidx
  on crm.commercial_documents(workspace_id, change_request_id) where change_request_id is not null;
drop index if exists crm.commercial_documents_proposal_invoice_uidx;
create unique index commercial_documents_proposal_invoice_uidx
  on crm.commercial_documents(workspace_id, proposal_id) where kind = 'invoice' and change_request_id is null;
alter table crm.proposal_collection_entries add column if not exists invoice_id text;
alter table crm.proposal_collection_entries add constraint proposal_collection_invoice_fk
  foreign key (workspace_id, invoice_id) references crm.commercial_documents(workspace_id, id);
