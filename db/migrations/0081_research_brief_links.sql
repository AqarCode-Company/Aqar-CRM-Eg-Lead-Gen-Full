-- A finding can inform several briefs, and a brief can cite several findings.
-- Keep the canonical finding and brief; the link contains no copied research text.
create table if not exists crm.research_brief_links (
  workspace_id text not null references crm.workspaces(id) on delete cascade,
  finding_id text not null,
  brief_id text not null,
  created_by_uid text not null,
  created_at timestamptz not null default now(),
  constraint research_brief_links_pk primary key (workspace_id, finding_id, brief_id),
  constraint research_brief_links_finding_fk foreign key (workspace_id, finding_id)
    references crm.research_findings(workspace_id, id) on delete cascade,
  constraint research_brief_links_brief_fk foreign key (workspace_id, brief_id)
    references crm.solution_briefs(workspace_id, id) on delete cascade
);
create index if not exists research_brief_links_brief_idx
  on crm.research_brief_links(workspace_id, brief_id, finding_id);
