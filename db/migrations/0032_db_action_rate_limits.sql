-- 0032_db_action_rate_limits.sql
-- The rate-limit store was created for the email relay and the Sheets proxy. Expensive DB actions
-- (model calls, provider syncs, queue drains, publishing) share the same limiter, so its action
-- vocabulary is extended here. The limits themselves are server-owned in api/_lib/db.ts.
alter table crm.api_rate_limits drop constraint if exists api_rate_limits_action_check;
alter table crm.api_rate_limits add constraint api_rate_limits_action_check
  check (action in (
    'email-send', 'sheets-fetch',
    'assistant-chat', 'assistant-eval-step', 'assistant-propose',
    'comms-queue', 'social-publish', 'social-tick', 'job-step',
    'templates-sync', 'social-replies-sync', 'social-metrics-sync', 'social-ads-sync'
  ));
