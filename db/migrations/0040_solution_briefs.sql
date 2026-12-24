-- 0040_solution_briefs.sql
-- Solution Studio's first domain: a brief, its requirements and its risks.
--
-- docs/architecture/general-plan.md defines Application 03 as Solution Design: Problem-to-Solution
-- Mapping, Solution Brief, Requirements, Scope Management, Feasibility Assessment, Risk Assessment
-- and Solution Versions. This migration creates the record those capabilities hang off.
--
-- Scope and feasibility are fields on the brief, not tables of their own: the plan describes them as
-- one assessment of one solution, and a separate row per assessment would have to be joined back to
-- answer "what did we decide about this brief". Requirements and risks are rows because there are
-- many per brief and each is cited separately.
--
-- Ownership: every row carries workspace_id with a foreign key to crm.workspaces, children carry a
-- composite key to their brief, and every table is additive - nothing existing is altered.

create table if not exists crm.solution_briefs (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  title text not null check (length(title) between 1 and 200),
  problem text not null default '',
  proposed_solution text not null default '',
  scope_included text not null default '',
  scope_excluded text not null default '',
  feasibility_verdict text not null default 'unknown'
    check (feasibility_verdict in ('unknown', 'feasible', 'conditional', 'infeasible')),
  feasibility_notes text not null default '',
  status text not null default 'draft' check (status in ('draft', 'review', 'approved', 'archived')),
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create index if not exists solution_briefs_ws_updated_idx
  on crm.solution_briefs (workspace_id, updated_at desc);

create table if not exists crm.solution_requirements (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  brief_id text not null,
  kind text not null default 'functional' check (kind in ('functional', 'non_functional')),
  statement text not null check (length(statement) between 1 and 500),
  priority text not null default 'should' check (priority in ('must', 'should', 'could', 'wont')),
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, brief_id) references crm.solution_briefs (workspace_id, id) on delete cascade
);

create index if not exists solution_requirements_brief_idx
  on crm.solution_requirements (workspace_id, brief_id, created_at);

create table if not exists crm.solution_risks (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  brief_id text not null,
  description text not null check (length(description) between 1 and 500),
  severity text not null default 'medium' check (severity in ('low', 'medium', 'high')),
  mitigation text not null default '',
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, brief_id) references crm.solution_briefs (workspace_id, id) on delete cascade
);

create index if not exists solution_risks_brief_idx
  on crm.solution_risks (workspace_id, brief_id, created_at);
