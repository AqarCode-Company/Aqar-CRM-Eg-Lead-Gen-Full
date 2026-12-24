-- Delivery projects that point at the CRM, and the checklist a handover is judged against.
--
-- 0041 built `crm.delivery_projects` with a `client_name` text column: the project knew the client
-- only as a string someone typed, so a project could not be opened from the company it belongs to,
-- could not be counted against an opportunity, and could not share the files the CRM already holds.
--
-- This migration adds the two links that make it a record in the CRM rather than a note beside it,
-- the checklist that says whether a project is ready to hand over, and the third attachment parent:
--
--   * `company_id` and `opportunity_id` are nullable. A project that predates this has no link and
--     nothing is backfilled, because guessing which company a typed name meant is worse than an
--     empty field. `client_name` stays, so an old row still reads.
--   * `crm.delivery_checklist_items` is the qualification checklist: one row per criterion, with the
--     state it is in and who put it there. A checklist row belongs to a project in the same
--     workspace, by the composite key, the same way every other child table in this schema does.
--   * `crm.attachments` gains `delivery_project_id`, so a client document is the attachment the CRM
--     already stores rather than a second store beside it. The parent check widens to four parents.
--
-- Rollback: 0046_delivery_project_links.down.sql. It deletes the attachments that belong to a
-- delivery project only, because the parent check narrows back to three and those rows would have
-- no parent left.

alter table crm.delivery_projects
  add column if not exists company_id text,
  add column if not exists opportunity_id text;

-- A workspace-qualified foreign key needs the pair to be unique on the referenced table, and
-- `crm.opportunities` has only its primary key on `id`. The constraint is additive and changes no
-- row; it is what lets the link below be checked in the same workspace rather than by id alone.
alter table crm.opportunities
  add constraint opportunities_workspace_id_uidx unique (workspace_id, id);

alter table crm.delivery_projects
  add constraint delivery_projects_workspace_company_fk
  foreign key (workspace_id, company_id) references crm.companies (workspace_id, id)
  on delete set null;

alter table crm.delivery_projects
  add constraint delivery_projects_workspace_opportunity_fk
  foreign key (workspace_id, opportunity_id) references crm.opportunities (workspace_id, id)
  on delete set null;

create index if not exists delivery_projects_ws_company_idx
  on crm.delivery_projects (workspace_id, company_id);

create index if not exists delivery_projects_ws_opportunity_idx
  on crm.delivery_projects (workspace_id, opportunity_id);

create table if not exists crm.delivery_checklist_items (
  id text primary key default gen_random_uuid()::text,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  project_id text not null,
  label text not null check (length(label) between 1 and 200),
  state text not null default 'pending'
    check (state in ('pending', 'met', 'waived')),
  note text not null default '',
  position integer not null default 0,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id),
  foreign key (workspace_id, project_id) references crm.delivery_projects (workspace_id, id)
    on delete cascade
);

create index if not exists delivery_checklist_items_project_idx
  on crm.delivery_checklist_items (workspace_id, project_id, position);

alter table crm.attachments
  add column if not exists delivery_project_id text;

alter table crm.attachments drop constraint if exists attachments_parent_ck;

alter table crm.attachments
  add constraint attachments_parent_ck
  check (num_nonnulls(company_id, opportunity_id, idea_id, delivery_project_id) >= 1);

alter table crm.attachments
  add constraint attachments_workspace_delivery_project_fk
  foreign key (workspace_id, delivery_project_id) references crm.delivery_projects (workspace_id, id)
  on delete cascade;

alter table crm.attachments validate constraint attachments_workspace_delivery_project_fk;

create index if not exists attachments_workspace_delivery_project_idx
  on crm.attachments (workspace_id, delivery_project_id, created_at desc);
