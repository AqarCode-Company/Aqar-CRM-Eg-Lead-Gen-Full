-- Rollback for 0044_idea_evaluation_attachments.sql.
--
-- Loses: every idea evaluation (the three criteria, their sector, the notes and who gave them), and
-- every attachment that belongs to an idea only. An attachment that also names a company survives,
-- minus its storage key and uploader. The stored objects in the bucket are not deleted by this file:
-- a down migration that removes rows cannot reach them, so the objects are left for the retention
-- job in docs/security/data-lifecycle-register.md.

-- `company_id` becomes mandatory again, so an idea-only row has nothing to point at.
delete from crm.attachments where company_id is null;

alter table crm.attachments drop constraint if exists attachments_workspace_idea_fk;
alter table crm.attachments drop constraint if exists attachments_parent_ck;
alter table crm.attachments alter column company_id set not null;

drop index if exists crm.attachments_workspace_storage_key_uidx;
drop index if exists crm.attachments_workspace_idea_idx;
drop index if exists crm.audit_logs_workspace_entity_idx;

alter table crm.attachments
  drop column if exists idea_id,
  drop column if exists storage_key,
  drop column if exists created_by_uid;

alter table crm.ideas drop constraint if exists ideas_evaluation_sector_fk;
alter table crm.ideas drop constraint if exists ideas_evaluation_time_ck;
alter table crm.ideas drop constraint if exists ideas_evaluation_criteria_ck;

alter table crm.ideas
  drop column if exists evaluation_impact,
  drop column if exists evaluation_confidence,
  drop column if exists evaluation_effort,
  drop column if exists evaluation_sector_id,
  drop column if exists evaluation_notes,
  drop column if exists evaluated_at,
  drop column if exists evaluated_by;
