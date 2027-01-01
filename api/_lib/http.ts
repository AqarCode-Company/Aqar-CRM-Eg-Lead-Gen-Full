import type { IncomingMessage, ServerResponse } from 'http';
import type { ApiResult } from './apiHandlers.js';

/** Shared request/response plumbing for the per-route Vercel functions. */
// 8 MiB accommodates the 6.8 MiB base64 envelope for a 5 MiB attachment plus JSON metadata.
const MAX_JSON_BODY_BYTES = 8 * 1024 * 1024;

export class RequestBodyError extends Error {
  constructor(
    readonly status: 400 | 413,
    message: string,
  ) {
    super(message);
    this.name = 'RequestBodyError';
  }
}

function parseJsonBody(raw: string): unknown {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new RequestBodyError(400, 'Request body must be valid JSON.');
  }
}

export function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<unknown> {
  const pre = req.body;
  if (pre !== undefined && pre !== null && pre !== '') {
    if (typeof pre === 'string') {
      if (Buffer.byteLength(pre, 'utf8') > MAX_JSON_BODY_BYTES) {
        throw new RequestBodyError(413, 'Request body is too large.');
      }
      return Promise.resolve(parseJsonBody(pre));
    }
    if (Buffer.isBuffer(pre)) {
      if (pre.byteLength > MAX_JSON_BODY_BYTES) {
        throw new RequestBodyError(413, 'Request body is too large.');
      }
      return Promise.resolve(parseJsonBody(pre.toString('utf8')));
    }
    const serialized = JSON.stringify(pre);
    if (serialized === undefined) throw new RequestBodyError(400, 'Request body must be valid JSON.');
    if (Buffer.byteLength(serialized, 'utf8') > MAX_JSON_BODY_BYTES) {
      throw new RequestBodyError(413, 'Request body is too large.');
    }
    return Promise.resolve(pre);
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let bytes = 0;
    let overflow = false;
    req.on('data', (chunk: Buffer | string) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += buffer.byteLength;
      if (bytes > MAX_JSON_BODY_BYTES) {
        overflow = true;
        chunks.length = 0;
        return;
      }
      if (!overflow) chunks.push(buffer);
    });
    req.on('end', () => {
      if (overflow) {
        reject(new RequestBodyError(413, 'Request body is too large.'));
        return;
      }
      try {
        resolve(parseJsonBody(Buffer.concat(chunks).toString('utf8')));
      } catch (error) {
        reject(error);
      }
    });
    req.on('aborted', () => reject(new RequestBodyError(400, 'Request body was interrupted.')));
    req.on('error', () => reject(new RequestBodyError(400, 'Request body could not be read.')));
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
