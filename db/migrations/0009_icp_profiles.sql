-- 0009_icp_profiles.sql
-- A named ICP the owner can pick again, instead of retyping the same profile for every campaign.
-- Rollback: 0009_icp_profiles.down.sql.
create table if not exists crm.icp_profiles (
  id           text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  name         text not null,
  profile      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists icp_profiles_name_idx on crm.icp_profiles (workspace_id, name);
