-- 0020_channel_feeds.down.sql
drop index if exists crm.channel_feed_nights_workspace_idx;
drop table if exists crm.channel_feed_nights;
drop index if exists crm.channel_feeds_out_token_idx;
drop index if exists crm.channel_feeds_workspace_idx;
drop table if exists crm.channel_feeds;
