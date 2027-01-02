-- Rollback of 0089_channel_sync_and_comms_rate_limits.sql.
-- Remove temporary counters before restoring 0088's accepted action vocabulary.

delete from crm.api_rate_limits
 where action in ('channel-feed-sync', 'comms-ingest', 'comms-results');

alter table crm.api_rate_limits drop constraint if exists api_rate_limits_action_check;

alter table crm.api_rate_limits add constraint api_rate_limits_action_check
  check (action in (
    'email-send', 'sheets-fetch',
    'assistant-chat', 'assistant-eval-step', 'assistant-propose',
    'comms-queue', 'social-publish', 'social-tick', 'job-step',
    'templates-sync', 'social-replies-sync', 'social-metrics-sync', 'social-ads-sync',
    'attachment-upload', 'channel-feed-read', 'website-check', 'web-search-run'
  ));
