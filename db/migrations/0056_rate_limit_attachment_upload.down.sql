-- Rollback of 0056_rate_limit_attachment_upload.sql.
--
-- Restores 0032's exact thirteen-value list. A limiter row for `attachment-upload` cannot survive the
-- narrower constraint, so those rows go first: they are per-workspace counters with a window that
-- expires, not records anything reads, and leaving them would make the rollback fail on its own
-- validation.

delete from crm.api_rate_limits where action = 'attachment-upload';

alter table crm.api_rate_limits drop constraint if exists api_rate_limits_action_check;

alter table crm.api_rate_limits add constraint api_rate_limits_action_check
  check (action in (
    'email-send', 'sheets-fetch',
    'assistant-chat', 'assistant-eval-step', 'assistant-propose',
    'comms-queue', 'social-publish', 'social-tick', 'job-step',
    'templates-sync', 'social-replies-sync', 'social-metrics-sync', 'social-ads-sync'
  ));
