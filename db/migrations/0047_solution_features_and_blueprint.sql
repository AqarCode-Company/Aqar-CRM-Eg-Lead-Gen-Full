-- 0047_solution_features_and_blueprint.sql
-- Solution Studio's next two capabilities: the features of a solution, and the delivery blueprint
-- that says how those features will be delivered.
--
-- docs/architecture/general-plan.md defines Application 03 as Solution Design: Problem-to-Solution
-- Mapping, Solution Brief, Requirements, Features, Scope Management, Feasibility Assessment, Risk
-- Assessment, Alternatives, Solution Versions, Approval, Delivery Blueprint. 0040 created the brief,
-- its requirements and its risks. This migration adds the two capabilities the owner's decision 11
-- leaves open to be added as they are needed - features and the delivery blueprint - and adds
-- nothing else: alternatives, versions and reviews stay unbuilt until the accepted-proposal handoff
-- is settled, exactly as that decision says.
--
-- Why these are tables and not fields. A feature is a unit of the solution the client is buying, and
-- there are many per brief, each cited on its own line of the blueprint; 0040 already made the same
-- call for requirements and risks. The blueprint is one plan per brief - two rows would be two
-- answers to "how will this be delivered" - so it is a row keyed by the brief, and its steps are
-- rows because a plan is a sequence and each step is added, reordered and removed on its own.
--
-- Why this does not duplicate Delivery & Success. 0041 owns the delivery project, its milestones and
-- its deliverables, and decision 1 keeps them there. The blueprint is the pre-handover plan that
-- belongs to the solution, and `handoff_project_id` is the one link between the two: the blueprint
-- names the project it became, and nothing here copies a milestone or a deliverable. A blueprint
-- with no project is a plan that has not been handed over yet, which is the normal state.
--
-- Ownership: every row carries workspace_id with a foreign key to crm.workspaces, children carry a
-- composite key to their parent so a step cannot point outside its own brief, and every table is
-- additive - nothing existing is altered.

create table if not exists crm.solution_features (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  brief_id text not null,
  title text not null check (length(title) between 1 and 200),
  description text not null default '',
  -- The same MoSCoW scale 0040 gives a requirement: a feature and a requirement are both something
  -- the client asked for, and two vocabularies for one question would have to be translated.
  priority text not null default 'should' check (priority in ('must', 'should', 'could', 'wont')),
  -- Where the feature stands in the solution, which is not the brief's status: a brief can be
  -- approved while one of its features is deferred.
  status text not null default 'proposed'
    check (status in ('proposed', 'accepted', 'deferred', 'dropped')),
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  -- What a blueprint step points at, so the database can refuse a step that delivers a feature of a
  -- different brief. See the feature foreign key on the steps table below.
  unique (workspace_id, brief_id, id),
  foreign key (workspace_id, brief_id) references crm.solution_briefs (workspace_id, id) on delete cascade
);

create index if not exists solution_features_brief_idx
  on crm.solution_features (workspace_id, brief_id, created_at);

create table if not exists crm.solution_blueprints (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  brief_id text not null,
  summary text not null default '',
  status text not null default 'draft'
    check (status in ('draft', 'ready', 'handed_off', 'archived')),
  -- The delivery project this blueprint became, when it is handed over. Nullable, and the API
  -- refuses `handed_off` without one: a plan marked handed over that names no project is a claim
  -- nobody can follow. ON DELETE NO ACTION because SET NULL would try to null workspace_id with it,
  -- which is NOT NULL - the same reason 0041 gives for its deliverable-to-milestone key. The API
  -- clears the link before a project is deleted, or refuses, rather than leaving a dangling id.
  handoff_project_id text,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  -- One blueprint per brief. Two would be two plans for one solution.
  unique (workspace_id, brief_id),
  -- What a step points at, so a step cannot belong to a blueprint of another brief.
  unique (workspace_id, id, brief_id),
  foreign key (workspace_id, brief_id) references crm.solution_briefs (workspace_id, id) on delete cascade,
  foreign key (workspace_id, handoff_project_id)
    references crm.delivery_projects (workspace_id, id) on delete no action
);

create index if not exists solution_blueprints_ws_updated_idx
  on crm.solution_blueprints (workspace_id, updated_at desc);

create table if not exists crm.solution_blueprint_steps (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  -- Both parents are carried, and both are part of a foreign key: the step's brief is the
  -- blueprint's brief, and the feature it delivers is a feature of that same brief. That is three
  -- statements the database makes instead of trusting the API to keep them in step.
  brief_id text not null,
  blueprint_id text not null,
  feature_id text,
  name text not null check (length(name) between 1 and 200),
  detail text not null default '',
  position integer not null default 0 check (position >= 0),
  estimate_days integer check (estimate_days is null or estimate_days > 0),
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, blueprint_id, brief_id)
    references crm.solution_blueprints (workspace_id, id, brief_id) on delete cascade,
  -- NO ACTION, not SET NULL, for the same reason as 0041: SET NULL would try to null workspace_id
  -- and brief_id with the feature id, and both are NOT NULL, so it cannot be written that way. A
  -- feature a step delivers therefore cannot be deleted from under it; the API refuses that with a
  -- clean 409 before the statement runs, and this is the floor under it. MATCH SIMPLE, the default,
  -- means a step with no feature is not checked, which is what the nullable column is for.
  -- DEFERRABLE INITIALLY DEFERRED is what makes the cascade work: deleting a brief (or a
  -- workspace) removes its features and its steps in one statement, and a constraint checked at the
  -- end of that statement would see the feature go before the step that points at it. Deferred to
  -- commit, the reference is already gone by the time it is checked, so the cascade succeeds. A
  -- feature deleted on its own still fails, at commit, which is the protection that is wanted.
  foreign key (workspace_id, brief_id, feature_id)
    references crm.solution_features (workspace_id, brief_id, id) on delete no action
    deferrable initially deferred
);

create index if not exists solution_blueprint_steps_blueprint_idx
  on crm.solution_blueprint_steps (workspace_id, blueprint_id, position);

create index if not exists solution_blueprint_steps_feature_idx
  on crm.solution_blueprint_steps (workspace_id, feature_id);

-- Two concurrent adds must not take the same position. The API allocates it under a lock on the
-- blueprint row, the same way 0041 allocates a milestone position; this index turns any future
-- mistake into a failed write instead of two steps sharing a number.
create unique index if not exists solution_blueprint_steps_position_uidx
  on crm.solution_blueprint_steps (workspace_id, blueprint_id, position);
