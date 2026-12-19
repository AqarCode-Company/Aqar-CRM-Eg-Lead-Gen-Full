-- 0025_workspace_qualified_campaign_job_fks.sql
-- Add tenant-qualified referential constraints for campaign and extraction-job children.
--
-- Parent IDs are globally unique today, but the original single-column FKs do not prove that
-- child.workspace_id matches the referenced parent's workspace. The composite keys below make
-- that invariant enforceable by PostgreSQL for all new writes.
--
-- Constraints are intentionally NOT VALID: existing production rows are not scanned or rejected
-- during deployment. New inserts/updates are enforced immediately. Historical validation is a
-- separate gated operation after the read-only production audit and remediation review.
--
-- Rollback: 0025_workspace_qualified_campaign_job_fks.down.sql.

create unique index if not exists companies_workspace_id_id_uidx
  on crm.companies (workspace_id, id);
create unique index if not exists contacts_workspace_id_id_uidx
  on crm.contacts (workspace_id, id);
create unique index if not exists campaigns_workspace_id_id_uidx
  on crm.campaigns (workspace_id, id);
create unique index if not exists campaign_steps_workspace_id_id_uidx
  on crm.campaign_steps (workspace_id, id);
create unique index if not exists campaign_targets_workspace_id_id_uidx
  on crm.campaign_targets (workspace_id, id);
create unique index if not exists jobs_workspace_id_id_uidx
  on crm.jobs (workspace_id, id);

alter table crm.campaign_steps
  add constraint campaign_steps_workspace_campaign_fk
  foreign key (workspace_id, campaign_id)
  references crm.campaigns (workspace_id, id)
  on delete cascade
  not valid;

alter table crm.campaign_targets
  add constraint campaign_targets_workspace_campaign_fk
  foreign key (workspace_id, campaign_id)
  references crm.campaigns (workspace_id, id)
  on delete cascade
  not valid;

alter table crm.campaign_targets
  add constraint campaign_targets_workspace_company_fk
  foreign key (workspace_id, company_id)
  references crm.companies (workspace_id, id)
  on delete cascade
  not valid;

alter table crm.campaign_targets
  add constraint campaign_targets_workspace_contact_fk
  foreign key (workspace_id, contact_id)
  references crm.contacts (workspace_id, id)
  on delete set null (contact_id)
  not valid;

alter table crm.campaign_sends
  add constraint campaign_sends_workspace_campaign_fk
  foreign key (workspace_id, campaign_id)
  references crm.campaigns (workspace_id, id)
  on delete cascade
  not valid;

alter table crm.campaign_sends
  add constraint campaign_sends_workspace_target_fk
  foreign key (workspace_id, target_id)
  references crm.campaign_targets (workspace_id, id)
  on delete cascade
  not valid;

alter table crm.campaign_sends
  add constraint campaign_sends_workspace_step_fk
  foreign key (workspace_id, step_id)
  references crm.campaign_steps (workspace_id, id)
  on delete set null (step_id)
  not valid;

alter table crm.job_items
  add constraint job_items_workspace_job_fk
  foreign key (workspace_id, job_id)
  references crm.jobs (workspace_id, id)
  on delete cascade
  not valid;

alter table crm.job_items
  add constraint job_items_workspace_company_fk
  foreign key (workspace_id, company_id)
  references crm.companies (workspace_id, id)
  on delete cascade
  not valid;
