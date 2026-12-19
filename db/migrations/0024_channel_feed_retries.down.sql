-- 0024_channel_feed_retries.down.sql
drop index if exists crm.channel_feeds_due_idx;
alter table crm.channel_feeds
  drop column if exists next_attempt_at,
  drop column if exists failure_count,
  drop column if exists last_attempt_at;
