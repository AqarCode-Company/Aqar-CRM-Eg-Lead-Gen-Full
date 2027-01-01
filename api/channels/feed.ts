import type { IncomingMessage, ServerResponse } from 'http';
import { consumeApiRateLimit, getDbPool } from '../_lib/db.js';
import { toIcs } from '../_lib/channelSync.js';
import { hashOutToken, syncStaleFeeds } from '../_lib/channelFeeds.js';
import { rereadDuePages } from '../_lib/pageRereads.js';
import { sendJson } from '../_lib/http.js';
import { enforceIpRateLimit } from '../_lib/ipRateLimit.js';
import { safeEqual } from '../_lib/secretBox.js';

/**
 * The feed a property pastes into Booking.com or Airbnb.
 *
 * The URL carries an opaque token rather than the workspace id, because whoever holds the link
 * can read which nights are taken. An unknown or revoked token answers 404 and nothing else,
 * so the route never confirms that a token nearly matched.
 *
 * The calendar is our own nights only: what the property sold here, not what a channel told us.
 *
 * The same function carries the scheduled pull, because the deployment has a fixed budget of
 * twelve functions and the two halves are one feature: a call with no token but with
 * `Authorization: Bearer $CRON_SECRET` reads every stale inbound calendar and answers with a
 * summary. Without that header a call with no token is a 401 and nothing else. The same clock reads
 * the cited pages that are due again (`pageRereads.ts`), after the calendars, because a calendar that
 * is late can double-book a room and a page that is late cannot.
 */
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!(await enforceIpRateLimit(req, res, 'api-channel-feed', 60, 60))) return;
  const url = new URL(req.url ?? '/', 'https://placeholder.local');
  const token = url.searchParams.get('token') ?? '';
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');

  if (!token) {
    await runScheduledSync(req, res);
    return;
  }

  if (token.length < 16) {
    res.statusCode = 404;
    res.end('Not found');
    return;
  }

  try {
    const feed = await getDbPool().query<{ id: string; workspace_id: string; listing_name: string }>(
      `select id, workspace_id, listing_name
         from crm.channel_feeds
        where out_token_hash = $1 and direction = 'out'
        limit 1`,
      [hashOutToken(token)],
    );
    const row = feed.rows[0];
    if (!row) {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }

    // A valid feed URL is a bearer credential. Limit reads per owning workspace using
    // the shared PostgreSQL window so Vercel and Express cannot multiply the allowance.
    const withinLimit = await consumeApiRateLimit(row.workspace_id, 'channel-feed-read', 120, 600);
    if (!withinLimit) {
      sendJson(res, 429, { error: 'Calendar feed rate limit exceeded. Retry later.' });
      return;
    }

    const nights = await getDbPool().query<{ night: string }>(
      `select to_char(night, 'YYYY-MM-DD') as night
         from crm.channel_feed_nights
        where workspace_id = $1
          and night >= current_date - interval '1 day'
        order by night`,
      [row.workspace_id],
    );

    const calendar = toIcs(
      nights.rows.map((entry) => entry.night),
      { name: row.listing_name },
    );

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.end(calendar);
  } catch {
    // A database that cannot be read is not a 500 to the channel: it is a feed we cannot serve.
    res.statusCode = 503;
    res.end('Unavailable');
  }
}

/** The cron half: pull every calendar that is missing or stale, read the pages that are due, and say what happened. */
async function runScheduledSync(req: IncomingMessage, res: ServerResponse) {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'POST') {
    sendJson(res, 405, { error: 'Use GET or POST.' });
    return;
  }
  const secret = process.env.CRON_SECRET ?? '';
  const header = String(req.headers.authorization ?? '');
  if (!secret || !safeEqual(header, `Bearer ${secret}`)) {
    sendJson(res, 401, { error: 'Not authorized.' });
    return;
  }
  try {
    const summary = await syncStaleFeeds();
    const pages = await rereadDuePages().catch((error: unknown) => {
      console.error('page re-reads failed', error instanceof Error ? error.name : 'unknown');
      return null;
    });
    sendJson(res, 200, { ...summary, pages });
  } catch {
    sendJson(res, 503, { error: 'Channel sync is unavailable.' });
  }
}
