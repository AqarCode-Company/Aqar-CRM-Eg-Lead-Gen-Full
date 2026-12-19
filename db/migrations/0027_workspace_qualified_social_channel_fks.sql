-- 0027_workspace_qualified_social_channel_fks.sql
-- Prevent social calendars/posts and channel-feed nights from crossing workspace boundaries.
-- NOT VALID keeps historical rows available for read-only audit/remediation while enforcing new writes.

create unique index if not exists social_accounts_workspace_id_uidx
  on crm.social_accounts (workspace_id, id);

create unique index if not exists social_calendars_workspace_id_uidx
  on crm.social_calendars (workspace_id, id);

create unique index if not exists channel_feeds_workspace_id_uidx
  on crm.channel_feeds (workspace_id, id);

alter table crm.social_calendars
  add constraint social_calendars_workspace_account_fk
  foreign key (workspace_id, account_id)
  references crm.social_accounts (workspace_id, id)
  on delete cascade
  not valid;

alter table crm.social_posts
  add constraint social_posts_workspace_calendar_fk
  foreign key (workspace_id, calendar_id)
  references crm.social_calendars (workspace_id, id)
  on delete cascade
  not valid;

alter table crm.social_posts
  add constraint social_posts_workspace_account_fk
  foreign key (workspace_id, account_id)
  references crm.social_accounts (workspace_id, id)
  on delete cascade
  not valid;

alter table crm.channel_feed_nights
  add constraint channel_feed_nights_workspace_feed_fk
  foreign key (workspace_id, feed_id)
  references crm.channel_feeds (workspace_id, id)
  on delete cascade
  not valid;
