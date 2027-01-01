-- Bound reads through bearer-like channel calendar feed URLs.
--
-- Feed tokens intentionally remain compatible with external calendar providers, which require a
-- URL they can poll. Once a token resolves to its owning workspace, reads share an atomic
-- PostgreSQL-backed limit across Vercel and Express instances.
--
-- Rollback removes only ephemeral limiter counters for this action before restoring the prior
-- action vocabulary.

alter table crm.api_rate_limits drop constraint if exists api_rate_limits_action_check;

alter table crm.api_rate_limits add constraint api_rate_limits_action_check
  check (action in (
    'email-send', 'sheets-fetch',
    'assistant-chat', 'assistant-eval-step', 'assistant-propose',
    'comms-queue', 'social-publish', 'social-tick', 'job-step',
    'templates-sync', 'social-replies-sync', 'social-metrics-sync', 'social-ads-sync',
    'attachment-upload', 'channel-feed-read'
  )) not valid;

alter table crm.api_rate_limits validate constraint api_rate_limits_action_check;
