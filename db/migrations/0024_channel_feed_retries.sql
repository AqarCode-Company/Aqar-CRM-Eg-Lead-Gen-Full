-- 0024_channel_feed_retries.sql
-- A pull that fails used to write the same column a successful pull writes: last_synced_at. That
-- made a failed feed look freshly read. The scheduled run picks up only feeds whose last_synced_at
-- is null or older than STALE_AFTER_MINUTES, so one failure pushed the next attempt out by three
-- hours, and with the daily cron by a day, unless someone pressed «زامن الآن» on the screen.
--
-- The attempt is now recorded on its own:
--   * last_synced_at keeps its meaning, "when this feed was last read successfully", and moves only
--     on success;
--   * last_attempt_at says when we last tried, whatever the outcome;
--   * failure_count counts consecutive failures and goes back to zero on a success;
--   * next_attempt_at is when the next automatic attempt is allowed. On a success it is the
--     ordinary staleness window; on a failure it is a delay that grows with failure_count (5, 15,
--     60 and then 180 minutes), so a channel that is briefly down is asked again on the next run and
--     one whose address is wrong settles at the normal cadence instead of being asked every run.
--     A null value means the feed has never been attempted, which is what makes it due.
--
-- Rollback: 0024_channel_feed_retries.down.sql.
--
-- Additive only: nothing here rewrites crm.channel_feed_nights, and a row that never failed is
-- only given a due time.

alter table crm.channel_feeds
  add column if not exists last_attempt_at timestamptz,
  add column if not exists failure_count integer not null default 0,
  add column if not exists next_attempt_at timestamptz;

-- Backfill. A row that has been synced has been attempted. The old code stamped a failure in the
-- same column as a success, so a feed that failed before this migration may still carry that
-- attempt as its last sync; the two are written apart from here on, and the first attempt after the
-- deploy corrects it.
update crm.channel_feeds
   set last_attempt_at = last_synced_at
 where last_attempt_at is null and last_synced_at is not null;

-- A row that is marked failed starts the retry schedule instead of looking fresh.
update crm.channel_feeds
   set failure_count = 1,
       next_attempt_at = coalesce(next_attempt_at, coalesce(last_attempt_at, now()) + interval '5 minutes')
 where last_status = 'failed' and failure_count = 0;

-- A row that is not failed gets the ordinary staleness window measured from its last success, so a
-- feed that is already overdue is due at the first run after the deploy. A feed that has never been
-- read keeps a null due time, which is what makes it due.
update crm.channel_feeds
   set next_attempt_at = last_synced_at + interval '180 minutes'
 where next_attempt_at is null
   and last_status <> 'failed'
   and direction = 'in'
   and ics_url is not null
   and last_synced_at is not null;

-- The scheduled run asks one question: which inbound feeds are due now.
create index if not exists channel_feeds_due_idx
  on crm.channel_feeds (next_attempt_at)
  where direction = 'in' and ics_url is not null;
