-- Agreed recurring service terms, recorded against an immutable contract version.
create table crm.contract_recurring_terms (
  workspace_id text not null,
  contract_id text not null,
  version integer not null,
  cadence text not null check (cadence in ('monthly', 'yearly')),
  amount_piasters bigint not null check (amount_piasters between 1 and 999999999999),
  starts_on date not null,
  ends_on date check (ends_on is null or ends_on > starts_on),
  service_description text not null check (length(btrim(service_description)) between 1 and 2000),
  acceptance_reference text not null check (length(btrim(acceptance_reference)) between 1 and 120),
  recorded_by text not null,
  recorded_at timestamptz not null default now(),
  primary key (workspace_id, contract_id, version),
  foreign key (workspace_id, contract_id, version)
    references crm.commercial_contract_versions(workspace_id, contract_id, version) on delete cascade
);
