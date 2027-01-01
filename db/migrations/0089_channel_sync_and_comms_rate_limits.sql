-- Bound remote calendar sync and API-token-capable communications writes per workspace.
-- These actions can perform outbound fetches or append large amounts of tenant activity.

alter table crm.api_rate_limits drop constraint if exists api_rate_limits_action_check;

alter table crm.api_rate_limits add constraint api_rate_limits_action_check
  check (action in (
    'email-send', 'sheets-fetch',
    'assistant-chat', 'assistant-eval-step', 'assistant-propose',
    'comms-queue', 'social-publish', 'social-tick', 'job-step',
    'templates-sync', 'social-replies-sync', 'social-metrics-sync', 'social-ads-sync',
    'attachment-upload', 'channel-feed-read', 'website-check', 'web-search-run',
    'channel-feed-sync', 'comms-ingest', 'comms-results'
  )) not valid;

alter table crm.api_rate_limits validate constraint api_rate_limits_action_check;
