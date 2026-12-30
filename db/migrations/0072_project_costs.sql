-- Delivery owns recorded project costs. Corrections reverse an entry without rewriting history.
-- Rollback: 0072_project_costs.down.sql (disposable databases only).
create table if not exists crm.delivery_project_costs (
  workspace_id text not null,
  id text not null,
  project_id text not null,
  kind text not null check (kind in ('cost', 'reversal')),
  amount_piasters bigint not null check (amount_piasters between 1 and 999999999999),
  reference text not null check (char_length(btrim(reference)) between 1 and 120),
  description text not null check (char_length(btrim(description)) between 1 and 500),
  reverses_id text,
  recorded_by text not null,
  recorded_at timestamptz not null default now(),
  primary key (workspace_id, id),
  unique (workspace_id, project_id, id),
  unique (workspace_id, reference),
  unique (workspace_id, reverses_id),
  foreign key (workspace_id, project_id) references crm.delivery_projects(workspace_id, id) on delete cascade,
  foreign key (workspace_id, project_id, reverses_id)
    references crm.delivery_project_costs(workspace_id, project_id, id),
  check ((kind = 'cost' and reverses_id is null) or (kind = 'reversal' and reverses_id is not null))
);
create index if not exists delivery_project_costs_project_idx
  on crm.delivery_project_costs(workspace_id, project_id, recorded_at, id);
