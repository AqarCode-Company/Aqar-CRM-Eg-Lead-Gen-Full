-- Add the expensive outbound website-check action to the shared limiter vocabulary.
-- The DB dispatcher consumes this limit after resolving and provisioning the authenticated
-- workspace and before the handler performs any outbound fetch.

alter table crm.api_rate_limits drop constraint if exists api_rate_limits_action_check;

alter table crm.api_rate_limits add constraint api_rate_limits_action_check
  check (action in (
    'email-send', 'sheets-fetch',
    'assistant-chat', 'assistant-eval-step', 'assistant-propose',
    'comms-queue', 'social-publish', 'social-tick', 'job-step',
    'templates-sync', 'social-replies-sync', 'social-metrics-sync', 'social-ads-sync',
    'attachment-upload', 'channel-feed-read', 'website-check'
  )) not valid;

alter table crm.api_rate_limits validate constraint api_rate_limits_action_check;
