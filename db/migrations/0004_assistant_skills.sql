-- 0004_assistant_skills.sql
--
-- Skills with versions and provenance, and an evaluation history.
-- Additive: existing assistant_skills rows keep working (they become version 1 of themselves).
-- Rollback: 0004_assistant_skills.down.sql. It drops the version and evaluation history.

alter table crm.assistant_skills
  add column if not exists job              text not null default 'any',
  add column if not exists triggers         text[] not null default '{}',
  add column if not exists current_version  integer not null default 1,
  add column if not exists origin           text not null default 'authored'
                                            check (origin in ('authored', 'imported', 'adapted')),
  add column if not exists source_fetched_at timestamptz,
  add column if not exists source_hash      text;

-- Every saved text of a skill. Evaluations point at a version, so a score never moves when the
-- skill is edited later.
create table if not exists crm.assistant_skill_versions (
  id            text primary key,
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  skill_id      text not null references crm.assistant_skills(id) on delete cascade,
  version       integer not null,
  title         text not null,
  body          text not null,
  content_hash  text not null,
  change_note   text not null default '',
  created_at    timestamptz not null default now(),
  unique (skill_id, version)
);

insert into crm.assistant_skill_versions
  (id, workspace_id, skill_id, version, title, body, content_hash, change_note)
select 'v1-' || s.id, s.workspace_id, s.id, 1, s.title, s.body, md5(s.body), 'initial'
  from crm.assistant_skills s
 where not exists (select 1 from crm.assistant_skill_versions v where v.skill_id = s.id);

-- One evaluation run: one skill version, one model, many cases and two arms.
create table if not exists crm.assistant_eval_runs (
  id            text primary key,
  workspace_id  text not null references crm.workspaces(id) on delete cascade,
  skill_id      text not null references crm.assistant_skills(id) on delete cascade,
  skill_version integer not null,
  job           text not null,
  provider_id   text,
  model_id      text not null,
  case_ids      text[] not null,
  created_at    timestamptz not null default now()
);
create index if not exists assistant_eval_runs_skill_idx
  on crm.assistant_eval_runs (workspace_id, skill_id, created_at desc);

-- The per-case results reuse assistant_skill_runs, extended.
alter table crm.assistant_skill_runs
  add column if not exists run_id        text references crm.assistant_eval_runs(id) on delete cascade,
  add column if not exists case_id       text,
  add column if not exists arm           text check (arm in ('with_skill', 'baseline')),
  add column if not exists skill_version integer,
  add column if not exists score         numeric(4,3),
  add column if not exists checks        jsonb,
  add column if not exists output        text,
  add column if not exists error         text,
  add column if not exists cost_usd      numeric(12,6);
create unique index if not exists assistant_skill_runs_case_arm_idx
  on crm.assistant_skill_runs (run_id, case_id, arm) where run_id is not null;
