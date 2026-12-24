import type { IncomingMessage, ServerResponse } from 'http';
import type { ApiResult } from './apiHandlers.js';

/** Shared request/response plumbing for the per-route Vercel functions. */
export function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<unknown> {
  if (req.body !== undefined && req.body !== null && req.body !== '') {
    return Promise.resolve(req.body);
  }
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

export function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.end(JSON.stringify(body));
}

export function sendResult(res: ServerResponse, result: ApiResult) {
  sendJson(res, result.status, result.body);
}

/**
 * CORS for the browser front-ends.
 *
 * The Next applications call /api/db on their own origin, so while an app is served from a
 * different origin than the API every call is cross-origin and has to survive a preflight. Before
 * this function, OPTIONS reached the route handler and came back 405 {"error":"Use POST."} with no
 * allow headers - verified against production on 2026-12-24 - so no cross-origin call from a
 * separately deployed app could be sent at all.
 *
 * The allow-list is read from CORS_ALLOWED_ORIGINS, comma-separated and matched exactly, so a new
 * preview or subdomain is a deployment variable rather than a code change. An origin that is not
 * listed gets no Access-Control-Allow-Origin: that is a deliberate list, not a wildcard.
 * Credentials are deliberately not allowed - the API authenticates with a bearer ID token, not a
 * cookie - so nothing here can be widened into "any site may call this as the signed-in user".
 */
export function applyCors(
  req: IncomingMessage,
  res: ServerResponse,
  // `process.env` is `ProcessEnv`, which has no declared members; reading one key off it is not
  // assignable to a narrower shape under the server tsconfig.
  env: { CORS_ALLOWED_ORIGINS?: string } = process.env as { CORS_ALLOWED_ORIGINS?: string },
): boolean {
  const origin = req.headers.origin;
  const allowed = (env.CORS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value.length > 0);

  // The answer depends on the request's Origin even when the origin is refused.
  res.setHeader('Vary', 'Origin');

  if (origin && allowed.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
  }

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }

  return false;
}
