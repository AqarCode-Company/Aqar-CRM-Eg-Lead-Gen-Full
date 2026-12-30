-- Internal recurring invoices and operator-confirmed allocations, separate from the original proposal.
create table crm.recurring_invoices (
  workspace_id text not null,
  id text not null,
  contract_id text not null,
  version integer not null,
  period_index integer not null check (period_index between 0 and 1200),
  period_start date not null,
  period_end date not null check (period_end > period_start),
  amount_piasters bigint not null check (amount_piasters between 1 and 999999999999),
  client_name text not null,
  description text not null,
  recorded_by text not null,
  issued_at timestamptz not null default now(),
  primary key (workspace_id, id),
  unique (workspace_id, contract_id, version, period_index),
  foreign key (workspace_id, contract_id, version)
    references crm.contract_recurring_terms(workspace_id, contract_id, version) on delete cascade
);
create table crm.recurring_invoice_entries (
  workspace_id text not null,
  id text not null,
  invoice_id text not null,
  kind text not null check (kind in ('collection', 'refund')),
  amount_piasters bigint not null check (amount_piasters between 1 and 999999999999),
  reference text not null check (length(btrim(reference)) between 1 and 120),
  recorded_by text not null,
  recorded_at timestamptz not null default now(),
  primary key (workspace_id, id),
  unique (workspace_id, reference),
  foreign key (workspace_id, invoice_id) references crm.recurring_invoices(workspace_id, id) on delete cascade
);
create index recurring_invoice_entries_invoice_idx on crm.recurring_invoice_entries(workspace_id, invoice_id);
