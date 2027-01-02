import type { IncomingMessage, ServerResponse } from 'http';
import { handleMetaOauth } from '../_lib/socialWebhooks.js';
import { sendJson } from '../_lib/http.js';
import { enforceIpRateLimit } from '../_lib/ipRateLimit.js';

/**
 * Where Meta sends the page owner back to. The workspace travels in the signed state, so this
 * route needs no session; a good connection is redirected into the app, a bad one gets the reason.
 */
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if ((req.method ?? 'GET').toUpperCase() !== 'GET') {
    sendJson(res, 405, { error: 'Meta returns here with a GET.' });
    return;
  }
  if (!(await enforceIpRateLimit(req, res, 'api-social-oauth', 20, 60))) return;
  const url = new URL(req.url ?? '/', 'https://placeholder.invalid');
  const query: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    query[key] = value;
  });
  const result = await handleMetaOauth(query);
  if (result.redirectTo) {
    res.statusCode = 302;
    res.setHeader('Location', result.redirectTo);
    res.end();
    return;
  }
  sendJson(res, result.status, result.body);
}
