/**
 * Channel sync: the listing feeds a property reads, and the one it publishes back.
 *
 * Booking.com, Airbnb and Expedia each publish an iCalendar URL per listing. Reading one tells us
 * which nights are already sold elsewhere; publishing one tells them which nights we sold. The
 * parsing, the night arithmetic and the calendar we write live in channelSync.ts, which the feed
 * route and the tests share. This module is the part that touches the database and the network:
 * what the screen lists, adding and removing a feed, the manual sync, and the periodic pull.
 *
 * Two rules hold throughout:
 *   * every statement is scoped by the caller's workspace id, never by a value from the body;
 *   * a feed's nights are replaced wholesale on each successful sync, so a cancellation at the
 *     channel frees the night here without anyone having to notice it.
 */
import { createHash, randomBytes } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';
import { nightsOf, parseIcs, reconcile } from './channelSync.js';
import { publicHostCheck, type HostCheck } from './skills.js';
import { fetchPinnedPublicHttp, fetchPinnedPublicHttps, resolvePublicHost, type PublicHostResolution } from './safeFetch.js';

export const CHANNELS = ['booking', 'airbnb', 'expedia', 'other'] as const;
export type Channel = (typeof CHANNELS)[number];

/** A calendar that is bigger than this is not a listing feed; refuse rather than read it. */
const MAX_CALENDAR_BYTES = 512 * 1024;
const FETCH_TIMEOUT_MS = 10_000;
/** A feed older than this is pulled again by the scheduled run. */
export const STALE_AFTER_MINUTES = 180;

/**
 * How long after a failed attempt the next automatic one is allowed, by consecutive failures. The
 * delay grows, so a channel that is briefly down is asked again on the next run, while one whose
 * address is simply wrong settles at the ordinary staleness window instead of being asked every
 * run. Past the last step a failed feed is pulled on the same cadence as a healthy one.
 */
const RETRY_DELAYS_MINUTES = [5, 15, 60, STALE_AFTER_MINUTES] as const;

/** The delay before the next automatic attempt, after this many consecutive failures. */
export function retryDelayMinutes(failureCount: number): number {
  const step = Math.min(Math.max(Math.trunc(failureCount) || 1, 1), RETRY_DELAYS_MINUTES.length);
  return RETRY_DELAYS_MINUTES[step - 1];
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function fail(status: number, error: string, code?: string): DbApiResult {
  return { status, body: code ? { error, code } : { error } };
}

export interface FeedInput {
  channel: Channel;
  listingName: string;
  direction: 'in' | 'out';
  icsUrl: string | null;
  companyId: string | null;
}

/**
 * Checks what the screen sent before anything reaches the database. The rules are the ones the
 * table enforces, said in a way the screen can show: a feed you read needs an address, a feed you
 * publish must not have one.
 */
export function validateFeedInput(
  raw: unknown,
): { ok: true; value: FeedInput } | { ok: false; error: string; code: string } {
  const body = asRecord(raw);
  const channel = text(body.channel) as Channel;
  const listingName = text(body.listingName);
  const direction = text(body.direction) || 'in';
  const icsUrl = text(body.icsUrl) || null;
  const companyId = text(body.companyId) || null;

  if (!CHANNELS.includes(channel)) {
    return { ok: false, error: 'Unknown channel.', code: 'CHANNEL_UNKNOWN' };
  }
  if (listingName.length < 2 || listingName.length > 120) {
    return { ok: false, error: 'A listing name is needed, between 2 and 120 characters.', code: 'LISTING_NAME' };
  }
  if (direction !== 'in' && direction !== 'out') {
    return { ok: false, error: 'A feed is either read from a channel or published to one.', code: 'DIRECTION' };
  }
  if (direction === 'in') {
    if (!icsUrl) {
      return { ok: false, error: 'Paste the calendar address the channel gave you.', code: 'ICS_URL_REQUIRED' };
    }
    let parsed: URL;
    try {
      parsed = new URL(icsUrl);
    } catch {
      return { ok: false, error: 'That is not a web address.', code: 'ICS_URL_INVALID' };
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'The calendar address has to start with http:// or https://.', code: 'ICS_URL_INVALID' };
    }
    if (icsUrl.length > 2000) {
      return { ok: false, error: 'That address is too long.', code: 'ICS_URL_INVALID' };
    }
  }
  return { ok: true, value: { channel, listingName, direction, icsUrl: direction === 'in' ? icsUrl : null, companyId } };
}

/** An opaque token for our own feed URL. Not derived from the workspace id. */
export function newOutToken(): string {
  return randomBytes(24).toString('hex');
}

/** Store only a one-way digest of an outbound bearer token. */
export function hashOutToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** The taken nights an iCalendar document describes, sorted. */
export function nightsFromIcs(document: string): string[] {
  const events = parseIcs(document);
  const nights = new Set<string>();
  for (const event of events) {
    for (const night of nightsOf({ start: event.start, end: event.end })) nights.add(night);
  }
  return [...nights].sort();
}

/**
 * Reads one calendar. One retry, because a channel's calendar host drops connections often enough
 * that a single failure says nothing about the feed. The second failure is the answer.
 */
export type CalendarErrorCode =
  | 'HTTP_404'
  | 'HTTP_4XX'
  | 'HTTP_5XX'
  | 'TIMEOUT'
  | 'UNREACHABLE'
  | 'NOT_CALENDAR'
  | 'TOO_LARGE';

/** Redirects are followed by hand so every hop is checked like the first address. */
const MAX_REDIRECTS = 4;

/**
 * Read a listing calendar over the network.
 *
 * `ics_url` is supplied by a workspace user, so it is untrusted: only http(s) addresses without
 * embedded credentials are fetched, and every hop (including redirects) must pass `hostCheck`,
 * which refuses private, loopback and link-local hosts. Redirects are therefore manual; the
 * default check is `publicHostCheck`.
 */
export async function fetchCalendar(
  url: string,
  fetchImpl: typeof fetch = fetch,
  hostCheck: HostCheck = publicHostCheck,
): Promise<{ ok: true; body: string } | { ok: false; code: CalendarErrorCode }> {
  let current = url.trim();
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let parsed: URL;
    try {
      parsed = new URL(current);
    } catch {
      return { ok: false, code: 'UNREACHABLE' };
    }
    if (
      (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
      parsed.username ||
      parsed.password ||
      (parsed.protocol === 'https:' && parsed.port && parsed.port !== '443') ||
      (parsed.protocol === 'http:' && parsed.port && parsed.port !== '80')
    ) {
      return { ok: false, code: 'UNREACHABLE' };
    }

    let resolution: PublicHostResolution | undefined;
    if (fetchImpl === fetch) {
      const checked = await resolvePublicHost(parsed.hostname);
      if (!checked.ok || (hostCheck !== publicHostCheck && !(await hostCheck(parsed.hostname)))) {
        return { ok: false, code: 'UNREACHABLE' };
      }
      resolution = checked;
    } else if (!(await hostCheck(parsed.hostname))) {
      return { ok: false, code: 'UNREACHABLE' };
    }

    const outcome = await fetchOnce(parsed, fetchImpl, resolution);
    if (outcome.kind === 'calendar') return { ok: true, body: outcome.body };
    if (outcome.kind === 'failure') return { ok: false, code: outcome.code };
    current = outcome.location;
  }
  // Too many redirects: treat the address as unreachable rather than chasing it further.
  return { ok: false, code: 'UNREACHABLE' };
}

type FetchOutcome =
  | { kind: 'calendar'; body: string }
  | { kind: 'failure'; code: CalendarErrorCode }
  | { kind: 'redirect'; location: string };

/** One checked hop: two attempts for a 5xx or a network error, none for a 4xx or a redirect. */
async function fetchOnce(parsed: URL, fetchImpl: typeof fetch, resolution?: PublicHostResolution): Promise<FetchOutcome> {
  let lastError: CalendarErrorCode = 'UNREACHABLE';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const requestInit: RequestInit = {
        signal: controller.signal,
        redirect: 'manual',
        headers: { Accept: 'text/calendar, text/plain;q=0.8, */*;q=0.5' },
      };
      const response = resolution
        ? parsed.protocol === 'https:'
          ? await fetchPinnedPublicHttps(parsed, requestInit, { resolution, timeoutMs: FETCH_TIMEOUT_MS, maxBytes: MAX_CALENDAR_BYTES })
          : await fetchPinnedPublicHttp(parsed, requestInit, { resolution, timeoutMs: FETCH_TIMEOUT_MS, maxBytes: MAX_CALENDAR_BYTES })
        : await fetchImpl(parsed.toString(), requestInit);
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) return { kind: 'failure', code: 'UNREACHABLE' };
        try {
          return { kind: 'redirect', location: new URL(location, parsed).toString() };
        } catch {
          return { kind: 'failure', code: 'UNREACHABLE' };
        }
      }
      if (!response.ok) {
        // A 404 or a 403 will not become a 200 on a second try: stop here and say so. The stored
        // value is a code, not a sentence, so the screen words it in the reader's language.
        if (response.status === 404) return { kind: 'failure', code: 'HTTP_404' };
        if (response.status >= 400 && response.status < 500) return { kind: 'failure', code: 'HTTP_4XX' };
        lastError = 'HTTP_5XX';
        continue;
      }
      const body = await response.text();
      if (body.length > MAX_CALENDAR_BYTES) {
        return { kind: 'failure', code: 'TOO_LARGE' };
      }
      if (!/BEGIN:VCALENDAR/i.test(body)) {
        return { kind: 'failure', code: 'NOT_CALENDAR' };
      }
      return { kind: 'calendar', body };
    } catch (error) {
      const aborted = error instanceof Error && error.name === 'AbortError';
      lastError = aborted ? 'TIMEOUT' : 'UNREACHABLE';
    } finally {
      clearTimeout(timer);
    }
  }
  return { kind: 'failure', code: lastError };
}


function appUrl(): string {
  return (process.env.APP_URL ?? '').replace(/\/+$/, '');
}

/** The URL a property pastes into a channel. Relative when APP_URL is not configured. */
export function outFeedPath(token: string): string {
  return `/api/channels/feed?token=${encodeURIComponent(token)}`;
}

export function outFeedUrl(token: string): string {
  const path = outFeedPath(token);
  return appUrl() ? `${appUrl()}${path}` : path;
}

interface FeedRow {
  id: string;
  channel: string;
  listing_name: string;
  direction: string;
  ics_url: string | null;
  out_token_hash?: string | null;
  last_synced_at: Date | null;
  last_attempt_at: Date | null;
  failure_count: number;
  next_attempt_at: Date | null;
  last_status: string;
  last_error: string | null;
  company_id: string | null;
  company_name: string | null;
}

/**
 * Everything the screen shows: the feeds, when each last synced, what each holds, and the URL of
 * the one we publish. The nights come back as the next stretch from today, because that is the
 * part a property cares about, plus a count of everything still held.
 */
export async function channelFeedsOverview(user: AuthUser): Promise<DbApiResult> {
  const pool = getDbPool();
  const feeds = await pool.query<FeedRow>(
    `select f.id, f.channel, f.listing_name, f.direction, f.ics_url, f.out_token_hash,
            f.last_synced_at, f.last_attempt_at, f.failure_count, f.next_attempt_at,
            f.last_status, f.last_error, f.company_id,
            coalesce(nullif(c.name_ar, ''), c.name_en) as company_name
       from crm.channel_feeds f
       left join crm.companies c on c.id = f.company_id and c.workspace_id = f.workspace_id
      where f.workspace_id = $1
      order by f.direction, f.channel, f.listing_name`,
    [user.uid],
  );

  const nights = await pool.query<{ feed_id: string; night: string }>(
    `select feed_id, to_char(night, 'YYYY-MM-DD') as night
       from crm.channel_feed_nights
      where workspace_id = $1 and night >= current_date - 1
      order by night`,
    [user.uid],
  );
  const byFeed = new Map<string, string[]>();
  for (const row of nights.rows) {
    const list = byFeed.get(row.feed_id) ?? [];
    list.push(row.night);
    byFeed.set(row.feed_id, list);
  }

  const items = feeds.rows.map((row) => {
    const held = byFeed.get(row.id) ?? [];
    return {
      id: row.id,
      channel: row.channel,
      listingName: row.listing_name,
      direction: row.direction,
      icsUrl: row.ics_url,
      lastSyncedAt: row.last_synced_at ? row.last_synced_at.toISOString() : null,
      lastAttemptAt: row.last_attempt_at ? row.last_attempt_at.toISOString() : null,
      failureCount: row.failure_count,
      nextRetryAt: row.next_attempt_at ? row.next_attempt_at.toISOString() : null,
      lastStatus: row.last_status,
      lastError: row.last_error,
      companyId: row.company_id,
      companyName: row.company_name,
      takenNights: held.length,
      upcomingNights: held.slice(0, 60),
      hasOutToken: row.direction === 'out' && Boolean(row.out_token_hash),
      outPath: null,
    };
  });

  return {
    status: 200,
    body: {
      feeds: items,
      staleAfterMinutes: STALE_AFTER_MINUTES,
      serverTime: new Date().toISOString(),
      appUrlConfigured: Boolean(appUrl()),
    },
  };
}

export async function channelFeedAdd(user: AuthUser, raw: unknown): Promise<DbApiResult> {
  const refused = await assertWritableWorkspace(user.uid);
  if (refused) return refused;

  const checked = validateFeedInput(raw);
  if (!checked.ok) return fail(400, checked.error, checked.code);
  const input = checked.value;

  const pool = getDbPool();
  if (input.companyId) {
    const company = await pool.query('select 1 from crm.companies where id = $1 and workspace_id = $2', [
      input.companyId,
      user.uid,
    ]);
    if (company.rowCount === 0) return fail(400, 'That company is not in this workspace.', 'COMPANY_UNKNOWN');
  }

  const existing = await pool.query<{ id: string }>(
    `select id from crm.channel_feeds
      where workspace_id = $1 and channel = $2 and listing_name = $3 and direction = $4`,
    [user.uid, input.channel, input.listingName, input.direction],
  );
  if ((existing.rowCount ?? 0) > 0) {
    return fail(409, 'That listing is already synced for this channel.', 'FEED_EXISTS');
  }

  const id = `feed_${randomBytes(9).toString('hex')}`;
  const token = input.direction === 'out' ? newOutToken() : null;
  const tokenHash = token ? hashOutToken(token) : null;
  await pool.query(
    `insert into crm.channel_feeds
       (id, workspace_id, company_id, channel, listing_name, direction, ics_url, out_token, out_token_hash, last_status)
     values ($1, $2, $3, $4, $5, $6, $7, null, $8, 'new')`,
    [id, user.uid, input.companyId, input.channel, input.listingName, input.direction, input.icsUrl, tokenHash],
  );

  return {
    status: 200,
    body: {
      id,
      outPath: token ? outFeedPath(token) : null,
      message: input.direction === 'out' ? 'Feed created. Paste its address into the channel.' : 'Feed added. Sync it to read the calendar.',
    },
  };
}

export async function channelFeedRemove(user: AuthUser, raw: unknown): Promise<DbApiResult> {
  const refused = await assertWritableWorkspace(user.uid);
  if (refused) return refused;
  const id = text(asRecord(raw).id);
  if (!id) return fail(400, 'Which feed?', 'FEED_ID');
  const result = await getDbPool().query('delete from crm.channel_feeds where id = $1 and workspace_id = $2', [
    id,
    user.uid,
  ]);
  if ((result.rowCount ?? 0) === 0) return fail(404, 'That feed is not in this workspace.', 'FEED_UNKNOWN');
  return { status: 200, body: { removed: id } };
}

export async function channelFeedRotate(user: AuthUser, raw: unknown): Promise<DbApiResult> {
  const refused = await assertWritableWorkspace(user.uid);
  if (refused) return refused;
  const id = text(asRecord(raw).id);
  if (!id) return fail(400, 'Which feed?', 'FEED_ID');
  const token = newOutToken();
  const tokenHash = hashOutToken(token);
  const result = await getDbPool().query(
    `update crm.channel_feeds set out_token = null, out_token_hash = $1, updated_at = now()
      where id = $2 and workspace_id = $3 and direction = 'out'`,
    [tokenHash, id, user.uid],
  );
  if ((result.rowCount ?? 0) === 0) return fail(404, 'That published feed is not in this workspace.', 'FEED_UNKNOWN');
  return { status: 200, body: { id, outPath: outFeedPath(token) } };
}

/**
 * Reads one feed and replaces the nights it holds. The diff comes back so the screen can say what
 * changed instead of only that something did.
 */
export async function channelFeedSync(
  user: AuthUser,
  raw: unknown,
  fetchImpl: typeof fetch = fetch,
  now: Date = new Date(),
  hostCheck: HostCheck = publicHostCheck,
): Promise<DbApiResult> {
  const refused = await assertWritableWorkspace(user.uid);
  if (refused) return refused;
  const id = text(asRecord(raw).id);
  if (!id) return fail(400, 'Which feed?', 'FEED_ID');

  const pool = getDbPool();
  const found = await pool.query<FeedRow>(
    `select id, channel, listing_name, direction, ics_url, last_synced_at,
            last_attempt_at, failure_count, next_attempt_at, last_status, last_error, company_id,
            null as company_name
       from crm.channel_feeds where id = $1 and workspace_id = $2`,
    [id, user.uid],
  );
  const feed = found.rows[0];
  if (!feed) return fail(404, 'That feed is not in this workspace.', 'FEED_UNKNOWN');
  if (feed.direction !== 'in' || !feed.ics_url) {
    return fail(400, 'This feed is the one you publish; there is nothing to read.', 'FEED_OUTBOUND');
  }

  const known = await pool.query<{ night: string }>(
    `select to_char(night, 'YYYY-MM-DD') as night
       from crm.channel_feed_nights where feed_id = $1 and workspace_id = $2`,
    [feed.id, user.uid],
  );
  const before = known.rows.map((row) => row.night);

  const fetched = await fetchCalendar(feed.ics_url, fetchImpl, hostCheck);
  if (!fetched.ok) {
    // A failure is recorded as an attempt, not as a sync. last_synced_at keeps the time of the last
    // pull that actually read the calendar, so the staleness check is not fooled into thinking this
    // feed was just read; next_attempt_at carries the retry, and its delay grows with each failure.
    const failureCount = feed.failure_count + 1;
    const retryAt = await pool.query<{ next_attempt_at: Date }>(
      `update crm.channel_feeds
          set last_status = 'failed', last_error = $1,
              last_attempt_at = $5::timestamptz, failure_count = failure_count + 1,
              next_attempt_at = $5::timestamptz + make_interval(mins => $2::int),
              updated_at = $5::timestamptz
        where id = $3 and workspace_id = $4
        returning next_attempt_at`,
      [fetched.code, retryDelayMinutes(failureCount), feed.id, user.uid, now.toISOString()],
    );
    return {
      status: 200,
      body: {
        id: feed.id,
        ok: false,
        error: fetched.code,
        added: [],
        removed: [],
        taken: before.length,
        failureCount,
        retryAt: retryAt.rows[0]?.next_attempt_at.toISOString() ?? null,
      },
    };
  }

  const after = nightsFromIcs(fetched.body);
  const diff = reconcile(before, after);

  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query('delete from crm.channel_feed_nights where feed_id = $1 and workspace_id = $2', [
      feed.id,
      user.uid,
    ]);
    for (const night of after) {
      await client.query(
        `insert into crm.channel_feed_nights (feed_id, workspace_id, night, source)
         values ($1, $2, $3, 'feed') on conflict (feed_id, night) do update set workspace_id = excluded.workspace_id, last_seen_at = now()`,
        [feed.id, user.uid, night],
      );
    }
    await client.query(
      `update crm.channel_feeds
          set last_status = 'ok', last_error = null, last_synced_at = $4::timestamptz,
              last_attempt_at = $4::timestamptz, failure_count = 0,
              next_attempt_at = $4::timestamptz + make_interval(mins => $3::int),
              updated_at = $4::timestamptz
        where id = $1 and workspace_id = $2`,
      [feed.id, user.uid, STALE_AFTER_MINUTES, now.toISOString()],
    );
    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }

  return {
    status: 200,
    body: {
      id: feed.id,
      ok: true,
      added: diff.added,
      removed: diff.removed,
      taken: after.length,
      syncedAt: new Date().toISOString(),
    },
  };
}

/**
 * The scheduled pull. Every inbound feed that is due is read once: one that has never been tried,
 * one whose last success is older than STALE_AFTER_MINUTES, or one that failed and whose retry delay
 * has passed. A failure no longer stamps the sync time, so a feed that failed is due again on the
 * schedule its failure count sets, not three hours later. One failing feed does not stop the others,
 * and the result is a summary the cron route returns.
 */
export async function syncStaleFeeds(
  fetchImpl: typeof fetch = fetch,
  now: Date = new Date(),
  hostCheck: HostCheck = publicHostCheck,
): Promise<{
  checked: number;
  ok: number;
  failed: number;
  failures: Array<{ id: string; error: string; retryAt: string | null }>;
}> {
  const pool = getDbPool();
  const due = await pool.query<{ id: string; workspace_id: string }>(
    `select id, workspace_id from crm.channel_feeds
      where direction = 'in' and ics_url is not null
        and (next_attempt_at is null or next_attempt_at <= $1::timestamptz)
      order by next_attempt_at nulls first
      limit 50`,
    [now.toISOString()],
  );

  let ok = 0;
  let failed = 0;
  const failures: Array<{ id: string; error: string; retryAt: string | null }> = [];
  for (const row of due.rows) {
    try {
      const result = await channelFeedSync(
        { uid: row.workspace_id, email: null, emailVerified: true },
        { id: row.id },
        fetchImpl,
        now,
        hostCheck,
      );
      const body = result.body as { ok?: boolean; error?: string; retryAt?: string | null };
      if (result.status === 200 && body.ok) {
        ok += 1;
      } else {
        failed += 1;
        failures.push({ id: row.id, error: body.error ?? 'Sync failed.', retryAt: body.retryAt ?? null });
      }
    } catch (error) {
      // A feed that takes the database down with it is still one feed: record it and read the next
      // one. Its attempt time was not written, so it stays due and the next run tries it again.
      console.error('channel feed sync failed', row.id, error);
      failed += 1;
      failures.push({ id: row.id, error: 'SYNC_ERROR', retryAt: null });
    }
  }
  return { checked: due.rowCount ?? 0, ok, failed, failures };
}
