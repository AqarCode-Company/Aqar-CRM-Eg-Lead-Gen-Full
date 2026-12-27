-- Rollback of 0052_delivery_onboarding_steps.sql.
--
-- Drops the kind of a checklist row. No row is deleted: without the column an onboarding step reads
-- as a qualification criterion, which is recoverable by hand where a deleted step is not.

alter table crm.delivery_checklist_items
  drop constraint if exists delivery_checklist_items_kind_ck,
  drop column if exists kind;
