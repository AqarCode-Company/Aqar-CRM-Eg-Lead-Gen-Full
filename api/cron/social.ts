import type { IncomingMessage, ServerResponse } from 'http';
import { handleSocialCron } from '../_lib/socialCron.js';
import { sendJson } from '../_lib/http.js';

/**
 * The cron entry point for scheduled posts. Vercel calls it with `Authorization: Bearer
 * $CRON_SECRET`; any other scheduler can call it with the same header. It publishes only posts
 * that are already approved and due.
 */
export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'POST') {
    sendJson(res, 405, { error: 'Use GET or POST.' });
    return;
  }
  const result = await handleSocialCron({
    headers: req.headers as Record<string, string | string[] | undefined>,
  });
  sendJson(res, result.status, result.body);
}
