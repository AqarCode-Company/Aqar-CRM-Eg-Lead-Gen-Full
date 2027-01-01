-- Rollback of 0090_assistant_provider_call_rate_limits.sql.
-- Remove temporary counters before restoring 0089's accepted action vocabulary.

delete from crm.api_rate_limits
 where action in (
   'comms-log', 'assistant-provider-test', 'assistant-provider-retest', 'assistant-provider-probe', 'assistant-provider-models', 'assistant-enrich-company'
 );

alter table crm.api_rate_limits drop constraint if exists api_rate_limits_action_check;

alter table crm.api_rate_limits add constraint api_rate_limits_action_check
  check (action in (
    'email-send', 'sheets-fetch',
    'assistant-chat', 'assistant-eval-step', 'assistant-propose',
    'comms-queue', 'social-publish', 'social-tick', 'job-step',
    'templates-sync', 'social-replies-sync', 'social-metrics-sync', 'social-ads-sync',
    'attachment-upload', 'channel-feed-read', 'website-check', 'web-search-run',
    'channel-feed-sync', 'comms-ingest', 'comms-results', 'comms-log'
  ));
