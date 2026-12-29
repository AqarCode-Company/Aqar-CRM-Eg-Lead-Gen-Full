-- Internal contract versions and scope changes. Acceptance references are recorded manually.
create table if not exists crm.commercial_contracts (
  workspace_id text not null,
  id text not null,
  proposal_id text not null,
  status text not null check (status in ('active')),
  current_version integer not null check (current_version > 0),
  created_at timestamptz not null default now(),
  primary key (workspace_id, id),
  unique (workspace_id, proposal_id),
  foreign key (workspace_id, proposal_id) references crm.commercial_proposals(workspace_id, id) on delete cascade
);
create table if not exists crm.commercial_contract_versions (
  workspace_id text not null,
  contract_id text not null,
  version integer not null check (version > 0),
  scope_text text not null check (char_length(btrim(scope_text)) between 1 and 20000),
  terms_text text not null check (char_length(btrim(terms_text)) between 1 and 20000),
  amount_piasters bigint not null check (amount_piasters between 0 and 999999999999),
  acceptance_reference text,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (workspace_id, contract_id, version),
  foreign key (workspace_id, contract_id) references crm.commercial_contracts(workspace_id, id) on delete cascade
);
create table if not exists crm.contract_change_requests (
  workspace_id text not null,
  id text not null,
  contract_id text not null,
  base_version integer not null,
  scope_text text not null check (char_length(btrim(scope_text)) between 1 and 20000),
  terms_text text not null check (char_length(btrim(terms_text)) between 1 and 20000),
  amount_piasters bigint not null check (amount_piasters between 0 and 999999999999),
  reason text not null check (char_length(btrim(reason)) between 1 and 2000),
  status text not null check (status in ('pending', 'internal_approved', 'approved', 'rejected')),
  internal_approved_by text,
  internal_approved_at timestamptz,
  decision_reference text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (workspace_id, id),
  foreign key (workspace_id, contract_id, base_version)
    references crm.commercial_contract_versions(workspace_id, contract_id, version) on delete cascade
);
create index if not exists contract_change_requests_contract_idx
  on crm.contract_change_requests(workspace_id, contract_id, created_at);
