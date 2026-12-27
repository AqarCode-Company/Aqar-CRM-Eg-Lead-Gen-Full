-- The rate-limit vocabulary the API actually uses.
--
-- `0032` widened `crm.api_rate_limits.action` to thirteen values. `api/_lib/db.ts` later added
-- `attachment-upload` to `DB_ACTION_RATE_LIMITS`, and the guard that consumes a limit before any
-- handler runs writes the action's own name into that column - so every attachment upload inserted a
-- word the check constraint had never allowed. The insert failed with 23514 on
-- `api_rate_limits_action_check`, the catch reported the limiter store unavailable, and the screen got
-- a 503 with code `unavailable`. No upload reached its handler, in any environment, and the row in the
-- database was never the problem.
--
-- This adds the missing word and nothing else. Staged `not valid` and then validated, so the rows that
-- are already there are proven against it rather than assumed: every existing row satisfies the
-- thirteen, so the validation is a scan.
--
-- `scripts/check-rate-limit-actions.mjs` holds the map in `db.ts` to this list from now on.
-- Rollback: 0056_rate_limit_attachment_upload.down.sql restores 0032's exact thirteen.

alter table crm.api_rate_limits drop constraint if exists api_rate_limits_action_check;

alter table crm.api_rate_limits add constraint api_rate_limits_action_check
  check (action in (
    'email-send', 'sheets-fetch',
    'assistant-chat', 'assistant-eval-step', 'assistant-propose',
    'comms-queue', 'social-publish', 'social-tick', 'job-step',
    'templates-sync', 'social-replies-sync', 'social-metrics-sync', 'social-ads-sync',
    'attachment-upload'
  )) not valid;

alter table crm.api_rate_limits validate constraint api_rate_limits_action_check;
