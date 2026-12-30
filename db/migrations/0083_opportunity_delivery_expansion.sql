-- Record which delivered project led to a new CRM opportunity.
-- Existing opportunities have no inferred source. The company must match the project.
-- Rollback: 0083_opportunity_delivery_expansion.down.sql, only after clearing recorded links.
alter table crm.delivery_projects
  add constraint delivery_projects_workspace_company_id_uq unique (workspace_id, company_id, id);

alter table crm.opportunities
  add column source_delivery_project_id text,
  add constraint opportunities_expansion_company_ck
    check (source_delivery_project_id is null or company_id is not null) not valid,
  add constraint opportunities_expansion_project_fk
    foreign key (workspace_id, company_id, source_delivery_project_id)
    references crm.delivery_projects (workspace_id, company_id, id) not valid;

alter table crm.opportunities validate constraint opportunities_expansion_company_ck;
alter table crm.opportunities validate constraint opportunities_expansion_project_fk;

create index opportunities_expansion_project_idx
  on crm.opportunities (workspace_id, source_delivery_project_id)
  where source_delivery_project_id is not null;
