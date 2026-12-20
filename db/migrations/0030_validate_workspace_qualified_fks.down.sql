-- Rollback for 0030_validate_workspace_qualified_fks.sql.
-- PostgreSQL cannot mark a validated constraint NOT VALID in place, so the rollback drops each
-- constraint and re-adds the definition from 0025/0027/0028/0029 unchanged. Re-adding NOT VALID
-- scans nothing, so this is cheap; the constraint stays enforced for new writes.

alter table crm.campaign_steps drop constraint if exists campaign_steps_workspace_campaign_fk;
alter table crm.campaign_steps
  add constraint campaign_steps_workspace_campaign_fk
  foreign key (workspace_id, campaign_id) references crm.campaigns (workspace_id, id)
  on delete cascade not valid;

alter table crm.campaign_targets drop constraint if exists campaign_targets_workspace_campaign_fk;
alter table crm.campaign_targets
  add constraint campaign_targets_workspace_campaign_fk
  foreign key (workspace_id, campaign_id) references crm.campaigns (workspace_id, id)
  on delete cascade not valid;

alter table crm.campaign_targets drop constraint if exists campaign_targets_workspace_company_fk;
alter table crm.campaign_targets
  add constraint campaign_targets_workspace_company_fk
  foreign key (workspace_id, company_id) references crm.companies (workspace_id, id)
  on delete cascade not valid;

alter table crm.campaign_targets drop constraint if exists campaign_targets_workspace_contact_fk;
alter table crm.campaign_targets
  add constraint campaign_targets_workspace_contact_fk
  foreign key (workspace_id, contact_id) references crm.contacts (workspace_id, id)
  on delete set null (contact_id) not valid;

alter table crm.campaign_sends drop constraint if exists campaign_sends_workspace_campaign_fk;
alter table crm.campaign_sends
  add constraint campaign_sends_workspace_campaign_fk
  foreign key (workspace_id, campaign_id) references crm.campaigns (workspace_id, id)
  on delete cascade not valid;

alter table crm.campaign_sends drop constraint if exists campaign_sends_workspace_target_fk;
alter table crm.campaign_sends
  add constraint campaign_sends_workspace_target_fk
  foreign key (workspace_id, target_id) references crm.campaign_targets (workspace_id, id)
  on delete cascade not valid;

alter table crm.campaign_sends drop constraint if exists campaign_sends_workspace_step_fk;
alter table crm.campaign_sends
  add constraint campaign_sends_workspace_step_fk
  foreign key (workspace_id, step_id) references crm.campaign_steps (workspace_id, id)
  on delete set null (step_id) not valid;

alter table crm.job_items drop constraint if exists job_items_workspace_job_fk;
alter table crm.job_items
  add constraint job_items_workspace_job_fk
  foreign key (workspace_id, job_id) references crm.jobs (workspace_id, id)
  on delete cascade not valid;

alter table crm.job_items drop constraint if exists job_items_workspace_company_fk;
alter table crm.job_items
  add constraint job_items_workspace_company_fk
  foreign key (workspace_id, company_id) references crm.companies (workspace_id, id)
  on delete cascade not valid;

alter table crm.social_calendars drop constraint if exists social_calendars_workspace_account_fk;
alter table crm.social_calendars
  add constraint social_calendars_workspace_account_fk
  foreign key (workspace_id, account_id) references crm.social_accounts (workspace_id, id)
  on delete cascade not valid;

alter table crm.social_posts drop constraint if exists social_posts_workspace_calendar_fk;
alter table crm.social_posts
  add constraint social_posts_workspace_calendar_fk
  foreign key (workspace_id, calendar_id) references crm.social_calendars (workspace_id, id)
  on delete cascade not valid;

alter table crm.social_posts drop constraint if exists social_posts_workspace_account_fk;
alter table crm.social_posts
  add constraint social_posts_workspace_account_fk
  foreign key (workspace_id, account_id) references crm.social_accounts (workspace_id, id)
  on delete cascade not valid;

alter table crm.channel_feed_nights drop constraint if exists channel_feed_nights_workspace_feed_fk;
alter table crm.channel_feed_nights
  add constraint channel_feed_nights_workspace_feed_fk
  foreign key (workspace_id, feed_id) references crm.channel_feeds (workspace_id, id)
  on delete cascade not valid;

alter table crm.channel_conversations drop constraint if exists channel_conversations_workspace_account_fk;
alter table crm.channel_conversations
  add constraint channel_conversations_workspace_account_fk
  foreign key (workspace_id, channel_account_id) references crm.channel_accounts (workspace_id, id)
  on delete cascade not valid;

alter table crm.channel_handoffs drop constraint if exists channel_handoffs_workspace_conversation_fk;
alter table crm.channel_handoffs
  add constraint channel_handoffs_workspace_conversation_fk
  foreign key (workspace_id, conversation_id) references crm.channel_conversations (workspace_id, id)
  on delete cascade not valid;
