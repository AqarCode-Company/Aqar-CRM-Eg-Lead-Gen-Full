import type { IncomingMessage, ServerResponse } from 'http';
import { handleDbAction, handlePublicWebsitePricing } from '../_lib/db.js';
import { applyCors, readJsonBody, RequestBodyError, sendJson } from '../_lib/http.js';
import { enforceIpRateLimit } from '../_lib/ipRateLimit.js';

// Match the shared 4 MiB application limit and stay below Vercel's default request-body ceiling.
export const config = { api: { bodyParser: { sizeLimit: '4mb' } } };

/**
 * The one function behind every /api/db/<action> route. Vercel Hobby allows 12 functions per
 * deployment, so actions are not separate files. Authentication, scoping and the action allow-list
 * all live in handleDbAction; an action it does not know is a 404 there.
 */
export default async function handler(
  req: IncomingMessage & { body?: unknown; query?: Record<string, string | string[] | undefined> },
  res: ServerResponse,
) {
  if (applyCors(req, res)) return;
  if (!(await enforceIpRateLimit(req, res, 'api-db', 300, 60))) return;
  const requestStartedAt = Date.now();
  const setDbApiTiming = () => {
    // Expose aggregate server processing time for browser waterfall attribution.
    // This contains no user identifiers, query text, or business data.
    res.setHeader('Server-Timing', `dbapi;dur=${Math.max(0, Date.now() - requestStartedAt)}`);
  };
  const raw = req.query?.action;
  // The router sets query.action; the URL is the fallback if it does not.
  const fromUrl = /\/api\/db\/([A-Za-z0-9-]+)/.exec(req.url ?? '')?.[1];
  const action = (Array.isArray(raw) ? raw[0] : raw) || fromUrl || '';
  res.setHeader('Cache-Control', 'no-store');
  if (action === 'website-pricing-public' && req.method === 'GET') {
    const result = await handlePublicWebsitePricing();
    setDbApiTiming();
    sendJson(res, result.status, result.body);
    return;
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Use POST.' });
    return;
  }
  let body: unknown;
  try {
    body = await readJsonBody(req);
  } catch (error) {
    setDbApiTiming();
    const failure = error instanceof RequestBodyError
      ? error
      : new RequestBodyError(400, 'Request body could not be read.');
    sendJson(res, failure.status, { error: failure.message });
    return;
  }
  const result = await handleDbAction(action, body, req.headers);
  setDbApiTiming();
  sendJson(res, result.status, result.body);
}
