-- 0051_delivery_link_delete_action.sql
-- Deleting a company or an opportunity clears the delivery project's link and keeps the project.
--
-- 0046 wrote both links as `on delete set null` over a composite key. Without a column list that
-- nulls every column of the key, workspace_id included, and workspace_id is NOT NULL: deleting a
-- linked company or opportunity fails with a not-null violation instead of clearing the link. The
-- application archives both records, so no screen reaches this today; a hard delete does.
--
-- The fix is the form 0045 already uses, `set null (<column>)`, which clears the link alone. 0046 is
-- applied in production, so it is corrected here and not edited.
--
-- Each constraint is replaced under its own name, NOT VALID and then validated, which is the staged
-- pattern of 0025-0030. No row is rewritten.
--
-- Rollback: 0051_delivery_link_delete_action.down.sql. It puts the 0046 delete action back, and the
-- failure with it. It loses no data.

alter table crm.delivery_projects
  drop constraint if exists delivery_projects_workspace_company_fk,
  drop constraint if exists delivery_projects_workspace_opportunity_fk;

alter table crm.delivery_projects
  add constraint delivery_projects_workspace_company_fk
  foreign key (workspace_id, company_id) references crm.companies (workspace_id, id)
  on delete set null (company_id)
  not valid;

alter table crm.delivery_projects
  add constraint delivery_projects_workspace_opportunity_fk
  foreign key (workspace_id, opportunity_id) references crm.opportunities (workspace_id, id)
  on delete set null (opportunity_id)
  not valid;

alter table crm.delivery_projects validate constraint delivery_projects_workspace_company_fk;
alter table crm.delivery_projects validate constraint delivery_projects_workspace_opportunity_fk;
