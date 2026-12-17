import type { IncomingMessage, ServerResponse } from 'http';
import { handleSocialCron } from '../_lib/socialCron.js';
import { sendJson } from '../_lib/http.js';

/**
 * The cron entry point for scheduled posts. Vercel calls it with `Authorization: Bearer
 * $CRON_SECRET`; any other scheduler can call it with the same header. It publishes only posts
 * that are already approved and due.
 */
export default async function handler(
  req: IncomingMessage & { query?: Record<string, string | string[]> },
  res: ServerResponse,
) {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'POST') {
    sendJson(res, 405, { error: 'Use GET or POST.' });
    return;
  }
  const url = new URL(req.url ?? '/', 'https://placeholder.invalid');
  const query: Record<string, string | string[]> = { ...(req.query ?? {}) };
  url.searchParams.forEach((value, key) => {
    query[key] = value;
  });
  const result = await handleSocialCron({
    query,
    headers: req.headers as Record<string, string | string[] | undefined>,
  });
  sendJson(res, result.status, result.body);
}
