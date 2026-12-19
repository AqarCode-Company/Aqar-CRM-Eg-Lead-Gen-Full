-- Rollback for 0025_workspace_qualified_campaign_job_fks.sql.
alter table crm.job_items drop constraint if exists job_items_workspace_company_fk;
alter table crm.job_items drop constraint if exists job_items_workspace_job_fk;
alter table crm.campaign_sends drop constraint if exists campaign_sends_workspace_step_fk;
alter table crm.campaign_sends drop constraint if exists campaign_sends_workspace_target_fk;
alter table crm.campaign_sends drop constraint if exists campaign_sends_workspace_campaign_fk;
alter table crm.campaign_targets drop constraint if exists campaign_targets_workspace_contact_fk;
alter table crm.campaign_targets drop constraint if exists campaign_targets_workspace_company_fk;
alter table crm.campaign_targets drop constraint if exists campaign_targets_workspace_campaign_fk;
alter table crm.campaign_steps drop constraint if exists campaign_steps_workspace_campaign_fk;

drop index if exists crm.jobs_workspace_id_id_uidx;
drop index if exists crm.campaign_targets_workspace_id_id_uidx;
drop index if exists crm.campaign_steps_workspace_id_id_uidx;
drop index if exists crm.campaigns_workspace_id_id_uidx;
drop index if exists crm.contacts_workspace_id_id_uidx;
drop index if exists crm.companies_workspace_id_id_uidx;
