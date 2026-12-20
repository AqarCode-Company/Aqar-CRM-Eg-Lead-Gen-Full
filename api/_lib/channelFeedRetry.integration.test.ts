import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Pool } from 'pg';
import { closeDbPool } from './db';
import { STALE_AFTER_MINUTES, retryDelayMinutes, syncStaleFeeds } from './channelFeeds';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

const prefix = `channel-retry-test-${Date.now()}`;
const GOOD_FEED = `${prefix}-good`;
const BROKEN_FEED = `${prefix}-broken`;
const FOREIGN_WORKSPACE = `${prefix}-foreign`;

const CALENDAR = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Booking.com//Calendar//EN',
  'BEGIN:VEVENT',
  'UID:res-1',
  'DTSTART;VALUE=DATE:20270103',
  'DTEND;VALUE=DATE:20270106',
  'SUMMARY:Reserved',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

let setupPool: Pool | undefined;
let server: http.Server | undefined;
let baseUrl = '';

interface FeedRow {
  last_status: string;
  last_synced_at: Date | null;
  last_attempt_at: Date | null;
  failure_count: number;
  next_attempt_at: Date | null;
  last_error: string | null;
}

/**
 * The retry is the part of the scheduled pull that nobody watches: a feed that fails has to come
 * back on its own. These run the real thing - the real sync, the real database, and a real HTTP
 * server that answers one calendar and fails the other - because a mocked failure proves only that
 * the mock was called.
 */
integration('channel feed retry', () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl!;
    setupPool = new Pool({ connectionString: databaseUrl, max: 1 });

    server = http.createServer((request, response) => {
      if (request.url === '/good.ics') {
        response.writeHead(200, { 'Content-Type': 'text/calendar' });
        response.end(CALENDAR);
        return;
      }
      // The channel is down: every attempt gets a 500, which is what a failed pull looks like.
      response.writeHead(500, { 'Content-Type': 'text/plain' });
      response.end('down');
    });
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    await setupPool.query(
      `insert into crm.workspaces (id, owner_id, owner_email, owner_name)
       values ($1, $1, 'channel-retry@test', 'channel retry test')
       on conflict (id) do nothing`,
      [prefix],
    );
    await setupPool.query(
      `insert into crm.channel_feeds (id, workspace_id, channel, listing_name, direction, ics_url, last_status)
       values ($1, $3, 'booking', 'Working listing', 'in', $2, 'new'),
              ($4, $3, 'airbnb', 'Broken listing', 'in', $5, 'new')`,
      [GOOD_FEED, `${baseUrl}/good.ics`, prefix, BROKEN_FEED, `${baseUrl}/broken.ics`],
    );
  });

  afterAll(async () => {
    await setupPool?.query('delete from crm.workspaces where id = any($1::text[])', [prefix, FOREIGN_WORKSPACE]);
    await closeDbPool();
    await setupPool?.end();
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  });

  const read = async (id: string): Promise<FeedRow> => {
    const result = await setupPool!.query<FeedRow>(
      `select last_status, last_synced_at, last_attempt_at, failure_count, next_attempt_at, last_error
         from crm.channel_feeds where id = $1`,
      [id],
    );
    return result.rows[0];
  };

  const firstRun = new Date('2026-12-19T09:00:00.000Z');
  const minutes = (count: number) => new Date(firstRun.getTime() + count * 60_000);

  it('records a failure as an attempt, reads the working feed in the same run, and leaves the sync time alone', async () => {
    // The test server listens on loopback; the SSRF guard is exercised by channelFeeds.test.ts.
    const run = await syncStaleFeeds(fetch, firstRun, async () => true);

    expect(run.checked).toBe(2);
    expect(run.ok).toBe(1);
    expect(run.failed).toBe(1);
    expect(run.failures[0]?.retryAt).toBe(minutes(retryDelayMinutes(1)).toISOString());

    const good = await read(GOOD_FEED);
    expect(good.last_status).toBe('ok');
    expect(good.last_synced_at?.toISOString()).toBe(firstRun.toISOString());
    expect(good.failure_count).toBe(0);
    expect(good.next_attempt_at?.toISOString()).toBe(minutes(STALE_AFTER_MINUTES).toISOString());

    const broken = await read(BROKEN_FEED);
    expect(broken.last_status).toBe('failed');
    expect(broken.last_error).toBe('HTTP_5XX');
    // The defect: this used to be stamped with the failure time, so the feed looked freshly read
    // and the staleness check skipped it for three hours.
    expect(broken.last_synced_at).toBeNull();
    expect(broken.last_attempt_at?.toISOString()).toBe(firstRun.toISOString());
    expect(broken.failure_count).toBe(1);
    expect(broken.next_attempt_at?.toISOString()).toBe(minutes(retryDelayMinutes(1)).toISOString());
  });

  it('is not asked again before the delay, and is asked again when it has passed', async () => {
    const tooSoon = await syncStaleFeeds(fetch, minutes(1), async () => true);
    expect(tooSoon.checked).toBe(0);

    const retry = await syncStaleFeeds(fetch, minutes(retryDelayMinutes(1) + 1), async () => true);
    expect(retry.checked).toBe(1);
    expect(retry.failed).toBe(1);
    expect(retry.failures[0]?.id).toBe(BROKEN_FEED);

    const broken = await read(BROKEN_FEED);
    expect(broken.failure_count).toBe(2);
    expect(broken.last_attempt_at?.toISOString()).toBe(minutes(retryDelayMinutes(1) + 1).toISOString());
    expect(broken.next_attempt_at?.toISOString()).toBe(minutes(retryDelayMinutes(1) + 1 + retryDelayMinutes(2)).toISOString());
  });

  it('never reassigns a legacy night row to the feed workspace on conflict', async () => {
    // A night row carrying the feed's id but owned by another workspace: the upsert must leave its
    // ownership alone instead of rewriting it from `excluded`.
    await setupPool!.query(
      `insert into crm.workspaces (id, owner_id, owner_email, owner_name)
       values ($1, $1, 'foreign@test', 'foreign') on conflict (id) do nothing`,
      [FOREIGN_WORKSPACE],
    );
    await setupPool!.query(
      `insert into crm.channel_feed_nights (feed_id, workspace_id, night, source)
       values ($1, $2, '2027-01-03', 'feed')`,
      [GOOD_FEED, FOREIGN_WORKSPACE],
    );

    const run = await syncStaleFeeds(fetch, new Date('2026-12-20T09:00:00.000Z'), async () => true);
    expect(run.ok).toBeGreaterThanOrEqual(1);

    const row = await setupPool!.query(
      'select workspace_id from crm.channel_feed_nights where feed_id = $1 and night = $2',
      [GOOD_FEED, '2027-01-03'],
    );
    expect(row.rows[0]?.workspace_id).toBe(FOREIGN_WORKSPACE);
  });

  it('grows the delay with each failure and settles at the ordinary window instead of hammering', async () => {
    expect([1, 2, 3, 4, 5, 20].map(retryDelayMinutes)).toEqual([5, 15, 60, 180, 180, 180]);
  });
});
