-- 0035_workflow_runtime.sql
-- The runtime side of the workflow engine: instances pinned to an immutable template version,
-- stage runs, and an append-only event history. Approvals and assignments come later.
-- A workflow coordinates other domains; it never owns their state. See docs/domain/workflow-engine.md.

create table if not exists crm.workflow_instances (
  id                 text primary key,
  workspace_id       text not null references crm.workspaces(id) on delete cascade,
  template_id        text not null,
  template_version_id text not null,
  subject_type       text not null
                     check (subject_type in ('company', 'opportunity', 'idea', 'solution', 'research_project', 'other')),
  subject_id         text not null,
  status             text not null default 'running'
                     check (status in ('running', 'completed', 'cancelled', 'failed')),
  current_stage_id   text,
  correlation_id     text,
  started_by         text,
  started_at         timestamptz not null default now(),
  finished_at        timestamptz,
  updated_at         timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, template_id)
    references crm.workflow_templates (workspace_id, id) on delete cascade,
  foreign key (workspace_id, template_version_id)
    references crm.workflow_template_versions (workspace_id, id) on delete cascade,
  foreign key (workspace_id, current_stage_id)
    references crm.workflow_stage_definitions (workspace_id, id),
  check (status = 'running' or finished_at is not null)
);

-- One running instance per template and subject; finished ones stay as history.
create unique index if not exists workflow_instances_one_running_idx
  on crm.workflow_instances (template_id, subject_type, subject_id)
  where status = 'running';
create index if not exists workflow_instances_workspace_idx
  on crm.workflow_instances (workspace_id, status, updated_at desc);
create index if not exists workflow_instances_subject_idx
  on crm.workflow_instances (workspace_id, subject_type, subject_id);

create table if not exists crm.workflow_stage_runs (
  id           text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  instance_id  text not null,
  stage_id     text not null,
  status       text not null default 'active'
               check (status in ('active', 'completed', 'skipped', 'rejected')),
  entered_at   timestamptz not null default now(),
  exited_at    timestamptz,
  outcome      text,
  unique (workspace_id, id),
  foreign key (workspace_id, instance_id)
    references crm.workflow_instances (workspace_id, id) on delete cascade,
  foreign key (workspace_id, stage_id)
    references crm.workflow_stage_definitions (workspace_id, id)
);

-- At most one open stage run per instance.
create unique index if not exists workflow_stage_runs_one_active_idx
  on crm.workflow_stage_runs (instance_id) where status = 'active';

create table if not exists crm.workflow_events (
  id              text primary key,
  workspace_id    text not null references crm.workspaces(id) on delete cascade,
  instance_id     text not null,
  stage_run_id    text,
  type            text not null check (type in ('started', 'transitioned', 'completed', 'cancelled', 'failed')),
  actor_label     text,
  payload         jsonb not null default '{}'::jsonb,
  idempotency_key text,
  sequence        bigint not null check (sequence > 0),
  occurred_at     timestamptz not null default now(),
  foreign key (workspace_id, instance_id)
    references crm.workflow_instances (workspace_id, id) on delete cascade,
  unique (instance_id, sequence),
  unique (instance_id, idempotency_key)
);

create index if not exists workflow_events_instance_idx
  on crm.workflow_events (workspace_id, instance_id, sequence);
