-- Internal, immutable commercial documents. Official tax submission is a separate integration.
create unique index if not exists proposal_collection_entries_proposal_id_uidx
  on crm.proposal_collection_entries(workspace_id, proposal_id, id);
create table if not exists crm.commercial_documents (
  workspace_id text not null,
  id text not null,
  proposal_id text not null,
  kind text not null check (kind in ('invoice', 'receipt', 'refund_receipt')),
  collection_entry_id text,
  invoice_id text,
  number text not null,
  snapshot jsonb not null,
  issued_at timestamptz not null default now(),
  primary key (workspace_id, id),
  unique (workspace_id, number),
  unique (workspace_id, collection_entry_id),
  foreign key (workspace_id, proposal_id) references crm.commercial_proposals(workspace_id, id) on delete cascade,
  foreign key (workspace_id, proposal_id, collection_entry_id)
    references crm.proposal_collection_entries(workspace_id, proposal_id, id),
  foreign key (workspace_id, invoice_id) references crm.commercial_documents(workspace_id, id),
  check ((kind = 'invoice' and collection_entry_id is null and invoice_id is null) or
         (kind in ('receipt', 'refund_receipt') and collection_entry_id is not null and invoice_id is not null))
);
create unique index if not exists commercial_documents_proposal_invoice_uidx
  on crm.commercial_documents(workspace_id, proposal_id) where kind = 'invoice';
