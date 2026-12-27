-- Rollback of 0051_delivery_link_delete_action.sql.
--
-- Restores the delete action 0046 wrote, so deleting a linked company or opportunity fails again
-- with a not-null violation on workspace_id. No row is changed and no data is lost.

alter table crm.delivery_projects
  drop constraint if exists delivery_projects_workspace_company_fk,
  drop constraint if exists delivery_projects_workspace_opportunity_fk;

alter table crm.delivery_projects
  add constraint delivery_projects_workspace_company_fk
  foreign key (workspace_id, company_id) references crm.companies (workspace_id, id)
  on delete set null;

alter table crm.delivery_projects
  add constraint delivery_projects_workspace_opportunity_fk
  foreign key (workspace_id, opportunity_id) references crm.opportunities (workspace_id, id)
  on delete set null;
