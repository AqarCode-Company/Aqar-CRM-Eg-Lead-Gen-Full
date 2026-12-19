-- Rollback for 0027_workspace_qualified_social_channel_fks.sql.
alter table crm.channel_feed_nights drop constraint if exists channel_feed_nights_workspace_feed_fk;
alter table crm.social_posts drop constraint if exists social_posts_workspace_account_fk;
alter table crm.social_posts drop constraint if exists social_posts_workspace_calendar_fk;
alter table crm.social_calendars drop constraint if exists social_calendars_workspace_account_fk;

drop index if exists crm.channel_feeds_workspace_id_uidx;
drop index if exists crm.social_calendars_workspace_id_uidx;
drop index if exists crm.social_accounts_workspace_id_uidx;
