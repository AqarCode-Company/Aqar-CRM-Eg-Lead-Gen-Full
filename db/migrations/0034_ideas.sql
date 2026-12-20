-- 0034_ideas.sql
-- The Idea domain: hypotheses with their own lifecycle, owned by the workspace.
-- An idea is not an opportunity, an assistant proposal, a market need or a pipeline stage; the
-- canonical registry and docs/domain/idea-aggregate.md record why no existing aggregate fits.

create table if not exists crm.ideas (
  id                text primary key,
  workspace_id      text not null references crm.workspaces(id) on delete cascade,
  title             text not null check (length(btrim(title)) between 1 and 160),
  summary           text,
  problem_statement text,
  hypothesis        text,
  target_audience   text,
  expected_value    text,
  origin            text not null default 'user'
                    check (origin in ('user', 'customer_feedback', 'competitor_gap', 'research_finding', 'support_issue', 'other')),
  origin_detail     text,
  sector_id         text,
  company_id        text,
  priority          smallint not null default 0 check (priority between 0 and 100),
  status            text not null default 'draft'
                    check (status in ('draft', 'submitted', 'under_review', 'validated', 'rejected', 'parked', 'converted', 'archived')),
  decision_reason   text,
  validation_notes  text,
  converted_type    text check (converted_type in ('research_project', 'solution', 'opportunity')),
  converted_id      text,
  converted_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (workspace_id, id),
  -- A conversion is all-or-nothing, and a converted idea must have its target.
  constraint ideas_conversion_type_and_target_ck
    check ((converted_type is null) = (converted_id is null)),
  constraint ideas_conversion_type_and_time_ck
    check ((converted_type is null) = (converted_at is null)),
  constraint ideas_converted_status_requires_target_ck
    check (status <> 'converted' or converted_id is not null),
  -- A rejection has to say why.
  constraint ideas_rejection_requires_reason_ck
    check (status <> 'rejected' or (decision_reason is not null and btrim(decision_reason) <> ''))
);

-- The optional sector and company have to belong to the same workspace as the idea. The handler
-- checks that today; these two composite foreign keys make the database enforce it as well, the way
-- every other cross-table relationship in this schema is enforced. A null sector or company is not
-- checked (MATCH SIMPLE), which is what an optional link needs.
create unique index if not exists sectors_workspace_id_id_uidx
  on crm.sectors (workspace_id, id);

alter table crm.ideas
  add constraint ideas_workspace_sector_fk
  foreign key (workspace_id, sector_id) references crm.sectors (workspace_id, id)
  not valid;

alter table crm.ideas
  add constraint ideas_workspace_company_fk
  foreign key (workspace_id, company_id) references crm.companies (workspace_id, id)
  not valid;

create index if not exists ideas_workspace_status_idx
  on crm.ideas (workspace_id, status, updated_at desc);
create index if not exists ideas_workspace_sector_idx
  on crm.ideas (workspace_id, sector_id);
create index if not exists ideas_workspace_company_idx
  on crm.ideas (workspace_id, company_id);
-- One idea per converted target, so a target can never be claimed twice.
create unique index if not exists ideas_workspace_converted_uidx
  on crm.ideas (workspace_id, converted_type, converted_id)
  where converted_id is not null;

-- The table is created in this migration and holds no rows, so validation is immediate; the
-- constraints are added NOT VALID first to keep the repository's staged-constraint pattern.
alter table crm.ideas validate constraint ideas_workspace_sector_fk;
alter table crm.ideas validate constraint ideas_workspace_company_fk;
