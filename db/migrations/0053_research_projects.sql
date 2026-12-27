-- Research projects: a question worth investigating, what was found, and what was concluded.
--
-- The market research app holds evidence, needs, pains and competitor findings, but nothing says why
-- they were collected or what they answered. A project organises them; it owns none of them:
--
--   * `crm.research_projects` is the aggregate. It is internal, or done for a client, and a client
--     project names its company.
--   * `crm.research_items` holds the four things a project states in words: objectives, questions,
--     hypotheses and conclusions. They share one shape and differ in the states each may be in, which
--     the check spells out per kind.
--   * `crm.research_findings` is what was learned, with how certain it is. `verified`, `estimate` and
--     `assumption` are kept apart so an estimate is never read back as a fact.
--   * `crm.research_finding_sources` cites `crm.evidence_sources`, which stays the owner of
--     provenance. No url or quote is copied here.
--   * `crm.research_validations` records each test of a hypothesis, so a changed mind keeps its past.
--
-- Every child reaches its parent through (workspace_id, id), so no row can hang off another
-- workspace's project. That a validation names a hypothesis, and a verified finding a source, is
-- checked in api/_lib/research.ts: neither can be said by a foreign key.
--
-- Additive: five new tables, no existing row changes.
-- Rollback: 0053_research_projects.down.sql.

create table if not exists crm.research_projects (
  id text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  title text not null,
  summary text not null default '',
  scope text not null default 'internal',
  company_id text,
  idea_id text,
  status text not null default 'draft',
  starts_on date,
  due_on date,
  concluded_at timestamptz,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint research_projects_workspace_id_id_key unique (workspace_id, id),
  constraint research_projects_title_ck check (length(btrim(title)) between 1 and 160),
  constraint research_projects_scope_ck check (scope in ('internal', 'client')),
  constraint research_projects_status_ck check (status in ('draft', 'active', 'concluded', 'archived')),
  constraint research_projects_dates_ck check (starts_on is null or due_on is null or due_on >= starts_on),
  constraint research_projects_concluded_time_ck check (status <> 'concluded' or concluded_at is not null),
  constraint research_projects_workspace_company_fk
    foreign key (workspace_id, company_id) references crm.companies (workspace_id, id)
    on delete set null (company_id),
  constraint research_projects_workspace_idea_fk
    foreign key (workspace_id, idea_id) references crm.ideas (workspace_id, id)
    on delete set null (idea_id)
);

create index if not exists research_projects_ws_status_idx
  on crm.research_projects (workspace_id, status, updated_at desc);
create index if not exists research_projects_ws_company_idx
  on crm.research_projects (workspace_id, company_id);
create index if not exists research_projects_ws_idea_idx
  on crm.research_projects (workspace_id, idea_id);

create table if not exists crm.research_items (
  id text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  project_id text not null,
  kind text not null,
  body text not null,
  state text not null,
  note text not null default '',
  position integer not null default 0,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint research_items_workspace_project_id_key unique (workspace_id, project_id, id),
  constraint research_items_body_ck check (length(btrim(body)) between 1 and 1000),
  constraint research_items_kind_state_ck check (
    (kind = 'objective' and state in ('open', 'met', 'dropped'))
    or (kind = 'question' and state in ('open', 'answered', 'dropped'))
    or (kind = 'hypothesis' and state in ('untested', 'supported', 'refuted', 'inconclusive'))
    or (kind = 'conclusion' and state = 'stated')
  ),
  constraint research_items_workspace_project_fk
    foreign key (workspace_id, project_id) references crm.research_projects (workspace_id, id)
    on delete cascade
);

create index if not exists research_items_ws_project_idx
  on crm.research_items (workspace_id, project_id, kind, position);

create table if not exists crm.research_findings (
  id text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  project_id text not null,
  question_id text,
  body text not null,
  certainty text not null default 'assumption',
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint research_findings_workspace_project_id_key unique (workspace_id, project_id, id),
  constraint research_findings_workspace_id_id_key unique (workspace_id, id),
  constraint research_findings_body_ck check (length(btrim(body)) between 1 and 2000),
  constraint research_findings_certainty_ck check (certainty in ('verified', 'estimate', 'assumption')),
  constraint research_findings_workspace_project_fk
    foreign key (workspace_id, project_id) references crm.research_projects (workspace_id, id)
    on delete cascade,
  constraint research_findings_workspace_question_fk
    foreign key (workspace_id, project_id, question_id)
    references crm.research_items (workspace_id, project_id, id)
    on delete set null (question_id)
);

create index if not exists research_findings_ws_question_idx
  on crm.research_findings (workspace_id, project_id, question_id);

create table if not exists crm.research_finding_sources (
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  finding_id text not null,
  source_id text not null,
  created_at timestamptz not null default now(),
  constraint research_finding_sources_pkey primary key (workspace_id, finding_id, source_id),
  constraint research_finding_sources_workspace_finding_fk
    foreign key (workspace_id, finding_id) references crm.research_findings (workspace_id, id)
    on delete cascade,
  constraint research_finding_sources_workspace_source_fk
    foreign key (workspace_id, source_id) references crm.evidence_sources (workspace_id, id)
    on delete cascade
);

create index if not exists research_finding_sources_ws_source_idx
  on crm.research_finding_sources (workspace_id, source_id);

create table if not exists crm.research_validations (
  id text primary key,
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  project_id text not null,
  hypothesis_id text not null,
  finding_id text,
  outcome text not null,
  note text not null default '',
  created_by_uid text not null,
  created_by_label text not null,
  created_at timestamptz not null default now(),
  constraint research_validations_outcome_ck check (outcome in ('supported', 'refuted', 'inconclusive')),
  constraint research_validations_workspace_hypothesis_fk
    foreign key (workspace_id, project_id, hypothesis_id)
    references crm.research_items (workspace_id, project_id, id)
    on delete cascade,
  constraint research_validations_workspace_finding_fk
    foreign key (workspace_id, project_id, finding_id)
    references crm.research_findings (workspace_id, project_id, id)
    on delete set null (finding_id)
);

create index if not exists research_validations_ws_hypothesis_idx
  on crm.research_validations (workspace_id, project_id, hypothesis_id, created_at desc);
create index if not exists research_validations_ws_finding_idx
  on crm.research_validations (workspace_id, project_id, finding_id);
