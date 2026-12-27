import { getDbPool, type AuthUser, type DbApiResult } from './db.js';

/**
 * What runs without anybody pressing a button, and whether it is keeping up.
 *
 * Three things do: calendars are pulled on a schedule, approved posts are published on a schedule,
 * and a site extraction works through its queue. Each already records its own outcome, so this only
 * reads those records. It never starts, retries or publishes anything.
 */

/** The calendar pull runs every fifteen minutes; two missed turns is late rather than waiting. */
const CALENDAR_LATE_MINUTES = 30;
/** Scheduled posts are published by a daily run, so a post is late only after a full day. */
const POST_LATE_HOURS = 25;
/** A publishing claim or a running extraction that has not moved for this long is stuck. */
const STUCK_MINUTES = 30;
const PROBLEM_LIMIT = 50;

export async function readAutomationMonitor(user: AuthUser): Promise<DbApiResult> {
  const pool = getDbPool();
  const [calendars, posts, extractions, problems] = await Promise.all([
    pool.query(
      `select count(*)::int as total,
              count(*) filter (where last_status = 'failed')::int as failed,
              count(*) filter (where next_attempt_at < now() - make_interval(mins => $2::int))::int as late,
              max(last_synced_at) as "lastSuccessAt", min(next_attempt_at) as "nextAt"
         from crm.channel_feeds
        where workspace_id = $1 and direction = 'in' and ics_url is not null`,
      [user.uid, CALENDAR_LATE_MINUTES],
    ),
    pool.query(
      `select count(*) filter (where status = 'scheduled')::int as total,
              count(*) filter (where status = 'failed')::int as failed,
              count(*) filter (where (status = 'scheduled' and scheduled_at < now() - make_interval(hours => $2::int))
                or (status = 'publishing' and updated_at < now() - make_interval(mins => $3::int)))::int as late,
              max(published_at) as "lastSuccessAt",
              min(scheduled_at) filter (where status = 'scheduled') as "nextAt"
         from crm.social_posts where workspace_id = $1`,
      [user.uid, POST_LATE_HOURS, STUCK_MINUTES],
    ),
    pool.query(
      `select count(*) filter (where status in ('queued', 'running'))::int as total,
              count(*) filter (where status = 'failed')::int as failed,
              count(*) filter (where status = 'running' and updated_at < now() - make_interval(mins => $2::int))::int as late,
              max(finished_at) filter (where status = 'done') as "lastSuccessAt", null as "nextAt"
         from crm.jobs where workspace_id = $1`,
      [user.uid, STUCK_MINUTES],
    ),
    pool.query(
      `select * from (
         select 'calendars' as kind, id, listing_name as name, last_error as error,
                coalesce(last_attempt_at, updated_at) as at, next_attempt_at as "retryAt"
           from crm.channel_feeds
          where workspace_id = $1 and direction = 'in' and ics_url is not null and last_status = 'failed'
         union all
         select 'posts', id, headline, error, updated_at, null
           from crm.social_posts where workspace_id = $1 and status = 'failed'
         union all
         select 'extractions', id, null, last_error, coalesce(finished_at, updated_at), null
           from crm.jobs where workspace_id = $1 and status = 'failed'
       ) failed
       order by at desc, id
       limit $2`,
      [user.uid, PROBLEM_LIMIT + 1],
    ),
  ]);
  return {
    status: 200,
    body: {
      calendars: calendars.rows[0],
      posts: posts.rows[0],
      extractions: extractions.rows[0],
      problems: problems.rows.slice(0, PROBLEM_LIMIT),
      hasMore: problems.rows.length > PROBLEM_LIMIT,
    },
  };
}
