-- Bound provider-backed web search so a single workspace cannot exhaust shared Tavily credits.
-- The DB dispatcher consumes this shared fixed-window limit before the outbound request.

alter table crm.api_rate_limits drop constraint if exists api_rate_limits_action_check;

alter table crm.api_rate_limits add constraint api_rate_limits_action_check
  check (action in (
    'email-send', 'sheets-fetch',
    'assistant-chat', 'assistant-eval-step', 'assistant-propose',
    'comms-queue', 'social-publish', 'social-tick', 'job-step',
    'templates-sync', 'social-replies-sync', 'social-metrics-sync', 'social-ads-sync',
    'attachment-upload', 'channel-feed-read', 'website-check', 'web-search-run'
  )) not valid;

alter table crm.api_rate_limits validate constraint api_rate_limits_action_check;
