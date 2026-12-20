-- 0036_workflow_foundation.sql
-- Versioned, workspace-owned workflow definitions and runtime records. The engine is separate from
-- CRM pipeline stages, campaigns, social publishing and extraction jobs.

create table crm.workflow_templates (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  template_key text not null check (length(template_key) between 1 and 80),
  name text not null check (length(name) between 1 and 160),
  description text not null default '',
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, template_key),
  constraint workflow_templates_owner_check check (created_by_uid = workspace_id)
);

create table crm.workflow_template_versions (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null,
  template_id text not null,
  version_no integer not null check (version_no > 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  unique (workspace_id, id),
  unique (workspace_id, template_id, version_no),
  foreign key (workspace_id, template_id)
    references crm.workflow_templates (workspace_id, id) on delete cascade,
  constraint workflow_template_versions_publication_check
    check ((status = 'draft' and published_at is null) or (status <> 'draft' and published_at is not null)),
  constraint workflow_template_versions_owner_check check (created_by_uid = workspace_id)
);

create table crm.workflow_stage_definitions (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null,
  template_version_id text not null,
  stage_key text not null check (length(stage_key) between 1 and 80),
  name text not null check (length(name) between 1 and 160),
  position integer not null check (position >= 0),
  is_terminal boolean not null default false,
  approval_required boolean not null default false,
  input_schema jsonb not null default '{}'::jsonb check (jsonb_typeof(input_schema) = 'object'),
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, template_version_id, id),
  unique (workspace_id, template_version_id, stage_key),
  unique (workspace_id, template_version_id, position),
  foreign key (workspace_id, template_version_id)
    references crm.workflow_template_versions (workspace_id, id) on delete cascade
);

create table crm.workflow_transition_rules (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null,
  template_version_id text not null,
  transition_key text not null check (length(transition_key) between 1 and 80),
  from_stage_id text not null,
  to_stage_id text not null,
  required_input_keys text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, template_version_id, transition_key),
  unique (workspace_id, template_version_id, from_stage_id, to_stage_id),
  foreign key (workspace_id, template_version_id, from_stage_id)
    references crm.workflow_stage_definitions (workspace_id, template_version_id, id) on delete cascade,
  foreign key (workspace_id, template_version_id, to_stage_id)
    references crm.workflow_stage_definitions (workspace_id, template_version_id, id) on delete cascade,
  constraint workflow_transition_rules_distinct_stages_check check (from_stage_id <> to_stage_id)
);

create index workflow_transition_rules_from_stage_fk_idx
  on crm.workflow_transition_rules (workspace_id, template_version_id, from_stage_id);
create index workflow_transition_rules_to_stage_fk_idx
  on crm.workflow_transition_rules (workspace_id, template_version_id, to_stage_id);

create table crm.workflow_instances (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  template_version_id text not null,
  current_stage_id text not null,
  title text not null check (length(title) between 1 and 200),
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'cancelled')),
  version integer not null default 1 check (version > 0),
  start_idempotency_key text not null check (length(start_idempotency_key) between 8 and 160),
  created_by_uid text not null,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  paused_at timestamptz,
  cancelled_at timestamptz,
  unique (workspace_id, id),
  unique (workspace_id, id, template_version_id),
  unique (workspace_id, start_idempotency_key),
  foreign key (workspace_id, template_version_id)
    references crm.workflow_template_versions (workspace_id, id) on delete cascade,
  foreign key (workspace_id, template_version_id, current_stage_id)
    references crm.workflow_stage_definitions (workspace_id, template_version_id, id),
  constraint workflow_instances_owner_check check (created_by_uid = workspace_id),
  constraint workflow_instances_completed_at_check check ((status = 'completed') = (completed_at is not null)),
  constraint workflow_instances_paused_at_check check ((status = 'paused') = (paused_at is not null)),
  constraint workflow_instances_cancelled_at_check check ((status = 'cancelled') = (cancelled_at is not null))
);

create index workflow_instances_version_fk_idx
  on crm.workflow_instances (workspace_id, template_version_id);
create index workflow_instances_current_stage_fk_idx
  on crm.workflow_instances (workspace_id, template_version_id, current_stage_id);

create table crm.workflow_stage_runs (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null,
  workflow_instance_id text not null,
  template_version_id text not null,
  stage_definition_id text not null,
  run_no integer not null check (run_no > 0),
  status text not null default 'active' check (status in ('active', 'completed', 'rejected', 'cancelled', 'skipped')),
  input_data jsonb not null default '{}'::jsonb check (jsonb_typeof(input_data) = 'object'),
  due_at timestamptz,
  entered_at timestamptz not null default now(),
  exited_at timestamptz,
  entered_by_uid text not null,
  unique (workspace_id, id),
  unique (workspace_id, workflow_instance_id, id),
  unique (workspace_id, workflow_instance_id, run_no),
  foreign key (workspace_id, workflow_instance_id, template_version_id)
    references crm.workflow_instances (workspace_id, id, template_version_id) on delete cascade,
  foreign key (workspace_id, template_version_id, stage_definition_id)
    references crm.workflow_stage_definitions (workspace_id, template_version_id, id) on delete cascade,
  constraint workflow_stage_runs_owner_check check (entered_by_uid = workspace_id),
  constraint workflow_stage_runs_exit_check check ((status = 'active') = (exited_at is null))
);

create index workflow_stage_runs_instance_fk_idx
  on crm.workflow_stage_runs (workspace_id, workflow_instance_id, template_version_id);
create index workflow_stage_runs_definition_fk_idx
  on crm.workflow_stage_runs (workspace_id, template_version_id, stage_definition_id);

create unique index workflow_stage_runs_one_active_per_instance_idx
  on crm.workflow_stage_runs (workspace_id, workflow_instance_id)
  where status = 'active';

create table crm.workflow_assignments (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null,
  workflow_instance_id text not null,
  stage_run_id text not null,
  assignee_uid text not null,
  assigned_by_uid text not null,
  status text not null default 'active' check (status in ('active', 'ended')),
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  unique (workspace_id, id),
  foreign key (workspace_id, workflow_instance_id, stage_run_id)
    references crm.workflow_stage_runs (workspace_id, workflow_instance_id, id) on delete cascade,
  constraint workflow_assignments_owner_check check (assignee_uid = workspace_id and assigned_by_uid = workspace_id),
  constraint workflow_assignments_end_check check ((status = 'ended') = (ended_at is not null))
);

create index workflow_assignments_stage_run_fk_idx
  on crm.workflow_assignments (workspace_id, workflow_instance_id, stage_run_id);

create unique index workflow_assignments_one_active_per_stage_idx
  on crm.workflow_assignments (workspace_id, stage_run_id)
  where status = 'active';

create table crm.workflow_approvals (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null,
  workflow_instance_id text not null,
  stage_run_id text not null,
  request_no integer not null check (request_no > 0),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_by_uid text not null,
  decided_by_uid text,
  decision_note text not null default '',
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (workspace_id, id),
  unique (workspace_id, stage_run_id, request_no),
  foreign key (workspace_id, workflow_instance_id, stage_run_id)
    references crm.workflow_stage_runs (workspace_id, workflow_instance_id, id) on delete cascade,
  constraint workflow_approvals_requester_check check (requested_by_uid = workspace_id),
  constraint workflow_approvals_decider_check check (decided_by_uid is null or decided_by_uid = workspace_id),
  constraint workflow_approvals_decision_state_check check ((status = 'pending' and decided_by_uid is null and decided_at is null)
      or (status <> 'pending' and decided_by_uid is not null and decided_at is not null))
);

create index workflow_approvals_stage_run_fk_idx
  on crm.workflow_approvals (workspace_id, workflow_instance_id, stage_run_id);

create table crm.workflow_events (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null,
  workflow_instance_id text not null,
  stage_run_id text,
  event_type text not null check (event_type in (
    'started', 'transitioned', 'assigned', 'approval_requested', 'approved', 'rejected',
    'paused', 'resumed', 'cancelled', 'completed', 'reopened'
  )),
  actor_uid text not null,
  idempotency_key text,
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, workflow_instance_id) references crm.workflow_instances (workspace_id, id) on delete cascade,
  foreign key (workspace_id, workflow_instance_id, stage_run_id)
    references crm.workflow_stage_runs (workspace_id, workflow_instance_id, id) on delete cascade,
  constraint workflow_events_actor_check check (actor_uid = workspace_id),
  constraint workflow_events_idempotency_key_check check (idempotency_key is null or length(idempotency_key) between 8 and 160)
);

create index workflow_events_stage_run_fk_idx
  on crm.workflow_events (workspace_id, workflow_instance_id, stage_run_id);

create unique index workflow_events_idempotency_idx
  on crm.workflow_events (workspace_id, workflow_instance_id, idempotency_key)
  where idempotency_key is not null;

create index workflow_instances_workspace_status_updated_idx
  on crm.workflow_instances (workspace_id, status, started_at desc);
create index workflow_events_instance_created_idx
  on crm.workflow_events (workspace_id, workflow_instance_id, created_at, id);

-- Immutability is enforced by the authenticated workflow API: published versions have no update
-- action, and revision always creates a new draft version. These tables are intentionally absent
-- from the generic write allowlist, which keeps application writes behind that version check.
-- Actor columns currently equal workspace_id because a workspace has one owner; multi-member
-- authorization must replace this compatibility rule before member assignments are introduced.
