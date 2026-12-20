-- 0030_validate_workspace_qualified_fks.sql
-- Validate the fifteen workspace-qualified foreign keys that 0025, 0027, 0028 and 0029 added as
-- NOT VALID. A NOT VALID foreign key enforces every new write immediately but leaves historical
-- rows unscanned; VALIDATE CONSTRAINT scans them once and, when none violates the constraint, marks
-- it validated so later readers and the planner can rely on it.
--
-- Read-only pre-check on production, 2026-12-20: the anti-join of each child table against its
-- parent over the composite key returned zero violating rows for all fifteen constraints.
--
-- Each VALIDATE takes SHARE UPDATE EXCLUSIVE on its table: concurrent reads and writes continue,
-- no row is rewritten, and the lock is released at the end of the statement.
--
-- Rollback: 0030_validate_workspace_qualified_fks.down.sql re-adds the constraints as NOT VALID.

alter table crm.campaign_steps
  validate constraint campaign_steps_workspace_campaign_fk;

alter table crm.campaign_targets
  validate constraint campaign_targets_workspace_campaign_fk;

alter table crm.campaign_targets
  validate constraint campaign_targets_workspace_company_fk;

alter table crm.campaign_targets
  validate constraint campaign_targets_workspace_contact_fk;

alter table crm.campaign_sends
  validate constraint campaign_sends_workspace_campaign_fk;

alter table crm.campaign_sends
  validate constraint campaign_sends_workspace_target_fk;

alter table crm.campaign_sends
  validate constraint campaign_sends_workspace_step_fk;

alter table crm.job_items
  validate constraint job_items_workspace_job_fk;

alter table crm.job_items
  validate constraint job_items_workspace_company_fk;

alter table crm.social_calendars
  validate constraint social_calendars_workspace_account_fk;

alter table crm.social_posts
  validate constraint social_posts_workspace_calendar_fk;

alter table crm.social_posts
  validate constraint social_posts_workspace_account_fk;

alter table crm.channel_feed_nights
  validate constraint channel_feed_nights_workspace_feed_fk;

alter table crm.channel_conversations
  validate constraint channel_conversations_workspace_account_fk;

alter table crm.channel_handoffs
  validate constraint channel_handoffs_workspace_conversation_fk;
