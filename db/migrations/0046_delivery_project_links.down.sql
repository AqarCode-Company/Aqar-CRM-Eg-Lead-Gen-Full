-- Rollback of 0046_delivery_project_links.sql.
--
-- The attachments that hang off a delivery project have no other parent, and the narrowed check
-- would refuse them, so they go with the column. Checklist rows cascade with the table.
delete from crm.attachments where delivery_project_id is not null;

alter table crm.attachments drop constraint if exists attachments_workspace_delivery_project_fk;
alter table crm.attachments drop constraint if exists attachments_parent_ck;
drop index if exists crm.attachments_workspace_delivery_project_idx;

alter table crm.attachments drop column if exists delivery_project_id;

alter table crm.attachments
  add constraint attachments_parent_ck
  check (num_nonnulls(company_id, opportunity_id, idea_id) >= 1);

drop table if exists crm.delivery_checklist_items;

drop index if exists crm.delivery_projects_ws_opportunity_idx;
drop index if exists crm.delivery_projects_ws_company_idx;

alter table crm.delivery_projects drop constraint if exists delivery_projects_workspace_opportunity_fk;
alter table crm.delivery_projects drop constraint if exists delivery_projects_workspace_company_fk;

alter table crm.delivery_projects
  drop column if exists opportunity_id,
  drop column if exists company_id;

alter table crm.opportunities drop constraint if exists opportunities_workspace_id_uidx;
