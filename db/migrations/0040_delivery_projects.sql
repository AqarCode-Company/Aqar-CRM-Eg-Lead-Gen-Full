-- 0040_delivery_projects.sql
-- Delivery & Success's first domain: a project, its milestones and its deliverables.
--
-- docs/architecture/general-plan.md defines Application 06 as Post-Sale Delivery and Customer
-- Lifecycle: Sales Handover, Client Onboarding, Delivery Projects, Milestones, Deliverables,
-- Client Documents, Support Cases, SLA Management, Customer Health, Renewal, Expansion. The user
-- approved building it; this migration creates the chain the delivery journey walks.
--
-- The project is the unit of delivery. A milestone is a point the project must reach, and a
-- deliverable is something the client receives; both belong to exactly one project, which is why
-- they carry a composite foreign key to it rather than a loose workspace-scoped id.
--
-- SLA and health live on the project as fields: they describe the state of one project at a time,
-- and a row per reading would have to be joined back to answer "how is this delivery doing".
-- Renewal and Expansion are not modelled here - they are commercial lifecycle events with their
-- own dates and owners, and inventing their shape now would be guessing.
--
-- Additive only: nothing existing is altered.

create table if not exists crm.delivery_projects (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  name text not null check (length(name) between 1 and 200),
  client_name text not null default '',
  handover_notes text not null default '',
  status text not null default 'planned'
    check (status in ('planned', 'in_progress', 'blocked', 'delivered', 'closed')),
  health text not null default 'unknown'
    check (health in ('unknown', 'green', 'amber', 'red')),
  sla_target_days integer check (sla_target_days is null or sla_target_days > 0),
  started_at timestamptz,
  due_at timestamptz,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create index if not exists delivery_projects_ws_updated_idx
  on crm.delivery_projects (workspace_id, updated_at desc);

create table if not exists crm.delivery_milestones (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  project_id text not null,
  name text not null check (length(name) between 1 and 200),
  position integer not null default 0 check (position >= 0),
  status text not null default 'pending' check (status in ('pending', 'reached', 'missed')),
  due_at timestamptz,
  reached_at timestamptz,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, project_id) references crm.delivery_projects (workspace_id, id) on delete cascade
);

create index if not exists delivery_milestones_project_idx
  on crm.delivery_milestones (workspace_id, project_id, position);

create table if not exists crm.delivery_deliverables (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  project_id text not null,
  milestone_id text,
  name text not null check (length(name) between 1 and 200),
  kind text not null default 'document'
    check (kind in ('document', 'access', 'training', 'handover', 'other')),
  status text not null default 'pending' check (status in ('pending', 'shared', 'accepted', 'rejected')),
  shared_at timestamptz,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, project_id) references crm.delivery_projects (workspace_id, id) on delete cascade
);

-- milestone_id is a plain column, not a foreign key: a composite key's ON DELETE SET NULL would try
-- to null workspace_id as well, which is NOT NULL. The API checks that the milestone belongs to the
-- same project before writing it, and deleting a milestone leaves its deliverables in place.
create index if not exists delivery_deliverables_milestone_idx
  on crm.delivery_deliverables (workspace_id, milestone_id);

create index if not exists delivery_deliverables_project_idx
  on crm.delivery_deliverables (workspace_id, project_id, created_at);
