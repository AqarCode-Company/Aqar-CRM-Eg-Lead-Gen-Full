-- 0035_workflow_definitions.sql
-- The definition side of the workflow engine: templates, immutable published versions, stages and
-- named transitions. Runtime tables (instances, stage runs, approvals, events) come later.
-- A workflow never owns another domain's state; it references it. See docs/domain/workflow-engine.md.

create table if not exists crm.workflow_templates (
  id          text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  key         text not null check (key ~ '^[a-z0-9][a-z0-9_-]{1,63}$'),
  name        text not null check (length(btrim(name)) between 1 and 160),
  description text,
  status      text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (workspace_id, key),
  unique (workspace_id, id)
);

create table if not exists crm.workflow_template_versions (
  id             text primary key,
  workspace_id   text not null references crm.workspaces(id) on delete cascade,
  template_id    text not null,
  version_number integer not null check (version_number > 0),
  status         text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_at   timestamptz,
  published_by   text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (workspace_id, id),
  unique (template_id, version_number),
  foreign key (workspace_id, template_id)
    references crm.workflow_templates (workspace_id, id) on delete cascade,
  check (status <> 'published' or published_at is not null)
);

create table if not exists crm.workflow_stage_definitions (
  id              text primary key,
  workspace_id    text not null references crm.workspaces(id) on delete cascade,
  version_id      text not null,
  key             text not null check (key ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  name            text not null check (length(btrim(name)) between 1 and 160),
  kind            text not null check (kind in ('start', 'active', 'approval', 'terminal')),
  position        integer not null default 0,
  required_fields jsonb not null default '[]'::jsonb check (jsonb_typeof(required_fields) = 'array'),
  created_at      timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, version_id, key),
  foreign key (workspace_id, version_id)
    references crm.workflow_template_versions (workspace_id, id) on delete cascade
);

create table if not exists crm.workflow_transition_rules (
  id                text primary key,
  workspace_id      text not null references crm.workspaces(id) on delete cascade,
  version_id        text not null,
  name              text not null check (name ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  from_stage_id     text not null,
  to_stage_id       text not null,
  requires_approval boolean not null default false,
  required_fields   jsonb not null default '[]'::jsonb check (jsonb_typeof(required_fields) = 'array'),
  created_at        timestamptz not null default now(),
  unique (workspace_id, version_id, name),
  foreign key (workspace_id, version_id)
    references crm.workflow_template_versions (workspace_id, id) on delete cascade,
  foreign key (workspace_id, from_stage_id)
    references crm.workflow_stage_definitions (workspace_id, id) on delete cascade,
  foreign key (workspace_id, to_stage_id)
    references crm.workflow_stage_definitions (workspace_id, id) on delete cascade
);

create index if not exists workflow_templates_workspace_idx
  on crm.workflow_templates (workspace_id, status, updated_at desc);
create index if not exists workflow_versions_template_idx
  on crm.workflow_template_versions (workspace_id, template_id, version_number desc);
create index if not exists workflow_stages_version_idx
  on crm.workflow_stage_definitions (workspace_id, version_id);
create index if not exists workflow_transitions_version_idx
  on crm.workflow_transition_rules (workspace_id, version_id);

-- One editable draft per template; published versions are immutable and accumulate as history.
create unique index if not exists workflow_versions_one_draft_idx
  on crm.workflow_template_versions (template_id) where status = 'draft';
