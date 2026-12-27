import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('the automatic work monitor (PostgreSQL)', () => {
  const run = randomUUID().slice(0, 8);
  const ws = `automation-${run}`;
  const other = `automation-other-${run}`;
  const as = (uid: string) => ({ uid, email: `${uid}@example.invalid`, emailVerified: true });
  let pool: ReturnType<typeof import('./db').getDbPool>;
  let read: typeof import('./automationMonitor').readAutomationMonitor;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('./db');
    pool = db.getDbPool();
    read = (await import('./automationMonitor')).readAutomationMonitor;
    await pool.query('insert into crm.workspaces (id, owner_id) values ($1, $1), ($2, $2)', [ws, other]);
    await pool.query(
      `insert into crm.channel_feeds (id, workspace_id, channel, listing_name, direction, ics_url, last_status, last_error, last_synced_at, last_attempt_at, next_attempt_at)
       values ($1 || '-ok', $1, 'booking', 'ok', 'in', 'https://a.invalid/1', 'ok', null, now(), now(), now() + interval '2 hours'),
              ($1 || '-late', $1, 'airbnb', 'late', 'in', 'https://a.invalid/2', 'ok', null, now() - interval '9 hours', now() - interval '9 hours', now() - interval '6 hours'),
              ($1 || '-bad', $1, 'expedia', 'bad', 'in', 'https://a.invalid/3', 'failed', 'HTTP 404', null, now(), now() + interval '5 minutes'),
              ($1 || '-out', $1, 'other', 'ours', 'out', null, 'new', null, null, null, null)`,
      [ws],
    );
    await pool.query(
      `insert into crm.social_accounts (id, workspace_id, platform, external_id, display_name, status)
       values ($1 || '-account', $1, 'facebook_page', $1, 'Page', 'connected')`,
      [ws],
    );
    await pool.query(
      `insert into crm.social_calendars (id, workspace_id, account_id, month) values ($1 || '-calendar', $1, $1 || '-account', '2026-12-01')`,
      [ws],
    );
    await pool.query(
      `insert into crm.social_posts (id, workspace_id, calendar_id, account_id, slot_date, status, headline, error, scheduled_at, published_at, updated_at)
       select $1 || '-' || p.id, $1, $1 || '-calendar', $1 || '-account', current_date, p.status, p.id, p.error, p.scheduled_at, p.published_at, p.updated_at
         from (values ('soon', 'scheduled', null, now() + interval '1 hour', null::timestamptz, now()),
                      ('missed', 'scheduled', null, now() - interval '2 days', null, now()),
                      ('stuck', 'publishing', null, now(), null, now() - interval '1 hour'),
                      ('out', 'published', null, now(), now(), now()),
                      ('refused', 'failed', 'token expired', now(), null, now() - interval '1 minute')
              ) as p(id, status, error, scheduled_at, published_at, updated_at)`,
      [ws],
    );
    await pool.query(
      `insert into crm.jobs (id, workspace_id, status, last_error, updated_at, finished_at)
       values ($1 || '-idle', $1, 'running', null, now() - interval '1 hour', null),
              ($1 || '-done', $1, 'done', null, now(), now()),
              ($1 || '-lost', $1, 'failed', 'no company', now(), now() - interval '1 day')`,
      [ws],
    );
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query('delete from crm.workspaces where id in ($1, $2)', [ws, other]);
    await (await import('./db')).closeDbPool();
  });

  it('counts what is waiting, late and failed, with each reason, newest first', async () => {
    const body = (await read(as(ws))).body as Record<string, any>;
    expect(body.calendars).toMatchObject({ total: 3, failed: 1, late: 1 });
    expect(body.calendars.lastSuccessAt).not.toBeNull();
    expect(body.posts).toMatchObject({ total: 2, failed: 1, late: 2 });
    expect(body.extractions).toMatchObject({ total: 1, failed: 1, late: 1, nextAt: null });
    expect(body.problems.map((row: { kind: string; error: string }) => [row.kind, row.error])).toEqual([
      ['calendars', 'HTTP 404'], ['posts', 'token expired'], ['extractions', 'no company'],
    ]);
    expect(body.hasMore).toBe(false);
  });

  it('shows another workspace nothing', async () => {
    const body = (await read(as(other))).body as Record<string, any>;
    for (const kind of ['calendars', 'posts', 'extractions']) expect(body[kind]).toMatchObject({ total: 0, failed: 0, late: 0 });
    expect(body.problems).toEqual([]);
  });
});
