create table crm.solution_brief_versions (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null,
  brief_id text not null,
  version_no integer not null check (version_no > 0),
  kind text not null check (kind in ('version', 'alternative')),
  label text not null check (length(label) between 1 and 200),
  snapshot jsonb not null,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  unique (workspace_id, brief_id, version_no),
  foreign key (workspace_id, brief_id) references crm.solution_briefs (workspace_id, id) on delete cascade
);
