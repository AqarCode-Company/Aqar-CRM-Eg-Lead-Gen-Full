-- Rollback of 0060_website_check_rate_limit.sql.
-- Remove temporary counters before restoring 0059's accepted action vocabulary.

delete from crm.api_rate_limits where action = 'website-check';

alter table crm.api_rate_limits drop constraint if exists api_rate_limits_action_check;

alter table crm.api_rate_limits add constraint api_rate_limits_action_check
  check (action in (
    'email-send', 'sheets-fetch',
    'assistant-chat', 'assistant-eval-step', 'assistant-propose',
    'comms-queue', 'social-publish', 'social-tick', 'job-step',
    'templates-sync', 'social-replies-sync', 'social-metrics-sync', 'social-ads-sync',
    'attachment-upload', 'channel-feed-read'
  ));
