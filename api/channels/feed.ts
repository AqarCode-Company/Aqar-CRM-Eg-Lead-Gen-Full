import type { IncomingMessage, ServerResponse } from 'http';
import { getDbPool } from '../_lib/db.js';
import { toIcs } from '../_lib/channelSync.js';

/**
 * The feed a property pastes into Booking.com or Airbnb.
 *
 * The URL carries an opaque token rather than the workspace id, because whoever holds the link
 * can read which nights are taken. An unknown or revoked token answers 404 and nothing else,
 * so the route never confirms that a token nearly matched.
 *
 * The calendar is our own nights only: what the property sold here, not what a channel told us.
 * The channel's own feed is read by the sync job, not by this route.
 */
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'https://placeholder.local');
  const token = url.searchParams.get('token') ?? '';
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');

  if (token.length < 16) {
    res.statusCode = 404;
    res.end('Not found');
    return;
  }

  try {
    const feed = await getDbPool().query<{ id: string; workspace_id: string; listing_name: string }>(
      `select id, workspace_id, listing_name
         from crm.channel_feeds
        where out_token = $1 and direction = 'out'
        limit 1`,
      [token],
    );
    const row = feed.rows[0];
    if (!row) {
      res.statusCode = 404;
      res.end('Not found');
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
