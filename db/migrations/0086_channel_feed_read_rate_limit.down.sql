-- Rollback of 0086_channel_feed_read_rate_limit.sql.
-- Remove only the temporary counters for this endpoint before restoring 0056's vocabulary.

delete from crm.api_rate_limits where action = 'channel-feed-read';

alter table crm.api_rate_limits drop constraint if exists api_rate_limits_action_check;

alter table crm.api_rate_limits add constraint api_rate_limits_action_check
  check (action in (
    'email-send', 'sheets-fetch',
    'assistant-chat', 'assistant-eval-step', 'assistant-propose',
    'comms-queue', 'social-publish', 'social-tick', 'job-step',
    'templates-sync', 'social-replies-sync', 'social-metrics-sync', 'social-ads-sync',
    'attachment-upload'
  ));
