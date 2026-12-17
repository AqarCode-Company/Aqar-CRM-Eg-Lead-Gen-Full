-- 0021_work_matching.sql
-- Saved posts and the skill profile they are scored against. There is no job feed behind this:
-- the input is a post he pasted or imported, and what is stored is the judgement about it.
-- Rollback: 0021_work_matching.down.sql.

create table if not exists crm.skill_profiles (
  workspace_id text primary key references crm.workspaces(id) on delete cascade,
  -- [{ name, aliases: [], weight: 1|2|3 }]
  skills       jsonb not null default '[]'::jsonb,
  updated_at   timestamptz not null default now()
);

create table if not exists crm.work_posts (
  id           text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  title        text not null,
  body         text not null,
  source_url   text,
  budget       text,
  -- The score is recomputed whenever the profile changes, so these are the values at the last
  -- scoring pass rather than a stored opinion that can drift.
  score        integer not null default 0,
  verdict      text not null default 'ask' check (verdict in ('take', 'ask', 'pass')),
  matched      jsonb not null default '[]'::jsonb,
  missing_core jsonb not null default '[]'::jsonb,
  red_flags    jsonb not null default '[]'::jsonb,
  status       text not null default 'new' check (status in ('new', 'shortlisted', 'applied', 'dropped')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists work_posts_workspace_idx on crm.work_posts (workspace_id, score desc);
