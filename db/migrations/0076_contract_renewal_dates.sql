-- Renewal dates are entered explicitly for a specific agreed contract version.
create table crm.contract_renewal_dates (
  workspace_id text not null,
  contract_id text not null,
  version integer not null,
  renewal_date date not null,
  lead_days integer not null check (lead_days between 1 and 180),
  updated_by text not null,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, contract_id, version),
  foreign key (workspace_id, contract_id, version)
    references crm.commercial_contract_versions(workspace_id, contract_id, version) on delete cascade
);
