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
  unique (workspace_id, template_key)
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
  constraint workflow_template_versions_published_at_ck
    check ((status = 'draft' and published_at is null) or (status <> 'draft' and published_at is not null))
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
  constraint workflow_transition_rules_distinct_stages_ck check (from_stage_id <> to_stage_id)
);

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
  -- No action on purpose: an instance must outlive the version it was started from, so deleting a
  -- template version is refused while any instance pins it. The workspace cascade still removes the
  -- instances and their versions in the same statement.
  foreign key (workspace_id, template_version_id)
    references crm.workflow_template_versions (workspace_id, id) on delete no action,
  foreign key (workspace_id, template_version_id, current_stage_id)
    references crm.workflow_stage_definitions (workspace_id, template_version_id, id),
  constraint workflow_instances_completed_at_ck check ((status = 'completed') = (completed_at is not null)),
  constraint workflow_instances_paused_at_ck check ((status = 'paused') = (paused_at is not null)),
  constraint workflow_instances_cancelled_at_ck check ((status = 'cancelled') = (cancelled_at is not null))
);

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
    references crm.workflow_stage_definitions (workspace_id, template_version_id, id),
  constraint workflow_stage_runs_exited_at_ck check ((status = 'active') = (exited_at is null))
);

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
  constraint workflow_assignments_ended_at_ck check ((status = 'ended') = (ended_at is not null))
);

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
  constraint workflow_approvals_decision_ck
    check ((status = 'pending' and decided_by_uid is null and decided_at is null)
        or (status <> 'pending' and decided_by_uid is not null and decided_at is not null))
);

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
  constraint workflow_events_idempotency_key_length_ck
    check (idempotency_key is null or length(idempotency_key) between 8 and 160)
);

create unique index workflow_events_idempotency_idx
  on crm.workflow_events (workspace_id, workflow_instance_id, idempotency_key)
  where idempotency_key is not null;

create index workflow_instances_workspace_status_updated_idx
  on crm.workflow_instances (workspace_id, status, started_at desc);
-- Child-side indexes: each one serves a foreign key whose parent delete cascades.
create index workflow_template_versions_template_idx
  on crm.workflow_template_versions (workspace_id, template_id);
create index workflow_stage_definitions_version_idx
  on crm.workflow_stage_definitions (workspace_id, template_version_id);
create index workflow_transition_rules_version_idx
  on crm.workflow_transition_rules (workspace_id, template_version_id);
create index workflow_transition_rules_from_stage_idx
  on crm.workflow_transition_rules (workspace_id, template_version_id, from_stage_id);
create index workflow_transition_rules_to_stage_idx
  on crm.workflow_transition_rules (workspace_id, template_version_id, to_stage_id);
create index workflow_assignments_stage_run_idx
  on crm.workflow_assignments (workspace_id, workflow_instance_id, stage_run_id);
create index workflow_approvals_stage_run_idx
  on crm.workflow_approvals (workspace_id, workflow_instance_id, stage_run_id);
create index workflow_events_instance_created_idx
  on crm.workflow_events (workspace_id, workflow_instance_id, created_at, id);

-- A published (or retired) definition is the exact contract used by existing instances. Its version
-- row and children may never be edited or deleted. Build a new draft version instead.
create function crm.prevent_published_workflow_version_mutation() returns trigger
language plpgsql as $$
begin
  -- Workspace and template cascades must be able to remove their dependent rows. Direct deletes
  -- still pass through at trigger depth 1 and remain blocked for published versions.
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return old; end if;
  if old.status <> 'draft' then
    raise exception 'Published workflow template versions are immutable';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger workflow_template_versions_immutable
  before update or delete on crm.workflow_template_versions
  for each row execute function crm.prevent_published_workflow_version_mutation();

create function crm.require_draft_workflow_definition() returns trigger
language plpgsql as $$
declare
  version_status text;
  old_version_status text;
  version_id text;
  version_workspace text;
begin
  -- Preserve direct immutability while allowing the foreign-key cascade of an explicit owner delete.
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return old; end if;
  if tg_op = 'DELETE' then
    version_id := old.template_version_id;
    version_workspace := old.workspace_id;
  else
    if tg_op = 'UPDATE' then
      select status into old_version_status
        from crm.workflow_template_versions
       where workspace_id = old.workspace_id and id = old.template_version_id;
      if old_version_status is distinct from 'draft' then
        raise exception 'Published workflow stage and transition definitions are immutable';
      end if;
    end if;
    version_id := new.template_version_id;
    version_workspace := new.workspace_id;
  end if;

  select status into version_status
    from crm.workflow_template_versions
   where workspace_id = version_workspace and id = version_id;
  if version_status is null and tg_op = 'DELETE' then return old; end if;
  if version_status is distinct from 'draft' then
    raise exception 'Workflow stage and transition definitions require a draft version';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger workflow_stage_definitions_draft_only
  before insert or update or delete on crm.workflow_stage_definitions
  for each row execute function crm.require_draft_workflow_definition();
create trigger workflow_transition_rules_draft_only
  before insert or update or delete on crm.workflow_transition_rules
  for each row execute function crm.require_draft_workflow_definition();
