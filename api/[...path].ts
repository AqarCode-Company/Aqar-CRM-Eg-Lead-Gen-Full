import type { IncomingMessage, ServerResponse } from 'http';
import { HEALTH_BODY, handleEmailSend, handleSheetsFetch } from '../src/server/apiHandlers';
import { OPENAPI_SPEC } from '../src/server/openapiSpec';

/**
 * Vercel function behind /api/*.
 *
 * It adapts Vercel's node request/response to the same handlers the Express server
 * uses, so the deployed API and the local dev API cannot drift apart.
 */
function readBody(req: IncomingMessage & { body?: unknown }): Promise<unknown> {
  if (req.body !== undefined && req.body !== null && req.body !== '') return Promise.resolve(req.body);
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

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.end(JSON.stringify(body));
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const pathname = url.pathname.replace(/\/+$/, '') || '/api';
  const method = (req.method ?? 'GET').toUpperCase();

  if (method === 'GET' && pathname === '/api/health') {
    return send(res, 200, HEALTH_BODY);
  }
  if (method === 'GET' && pathname === '/api/v1/openapi.json') {
    return send(res, 200, OPENAPI_SPEC);
  }
  if (method === 'POST' && pathname === '/api/sheets/fetch') {
    const result = await handleSheetsFetch(await readBody(req));
    return send(res, result.status, result.body);
  }
  if (method === 'POST' && pathname === '/api/email/send') {
    const result = await handleEmailSend(await readBody(req));
    return send(res, result.status, result.body);
  }

  return send(res, 404, { error: `No API route for ${method} ${pathname}` });
}
