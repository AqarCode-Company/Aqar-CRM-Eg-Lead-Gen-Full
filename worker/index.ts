/**
 * The Worker entry: one fetch handler for the whole AqarCode CRM.
 *
 * Two jobs, in this order:
 *   1. /api/* runs the existing handlers from api/ through the Node-shaped
 *      adapter in ./http-adapter.ts. The route table below mirrors the mounting
 *      order in server.ts line for line, so the Worker and the Express host
 *      answer the same paths with the same bodies.
 *   2. everything else is a static asset from dist/, with the SPA fallback
 *      declared in wrangler.jsonc (not_found_handling: single-page-application).
 *
 * Nothing in api/ or src/ changes because of this file.
 */
import { HEALTH_BODY, handleEmailSend, handleSheetsFetch } from '../api/_lib/apiHandlers';
import { handleResendWebhook } from '../api/_lib/webhooks';
import { OPENAPI_SPEC } from '../api/_lib/openapiSpec';
import { getDbPool, handleDbAction, handlePublicWebsitePricing, runWithRequestDbPool } from '../api/_lib/db';
import { handleMetaWebhook } from '../api/_lib/socialWebhooks';
import { handleTelegramWebhook } from '../api/_lib/telegramChatbot';
import { increment, observe, renderPrometheus, statusClass } from '../api/_lib/metrics';
import { safeEqual } from '../api/_lib/secretBox';
import channelFeedHandler from '../api/channels/feed';
import socialCronHandler from '../api/cron/social';
import socialDataDeletionHandler from '../api/social/data-deletion';
import socialOauthHandler from '../api/social/oauth';
import { createRequestShim, createResponseShim, readBody, type RequestShim, type ResponseShim } from './http-adapter';

/** The part of the Workers execution context this entry uses. */
interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  DATABASE_URL?: string;
  METRICS_TOKEN?: string;
  [key: string]: unknown;
}

type Handler = (req: RequestShim, res: ResponseShim) => void | Promise<void>;

function json(res: ResponseShim, status: number, body: unknown): ResponseShim {
  return res.status(status).json(body);
}

/** Bounded dependency check, the same shape /api/ready answers on Express. */
async function checkReadiness(): Promise<{ ready: boolean; checks: Record<string, string> }> {
  const checks: Record<string, string> = {};
  let ready = true;
  // Five seconds, not one and a half. On the Worker this probe opens a fresh connection, because a
  // database client there belongs to the request that opened it, so it measures a cold WebSocket
  // handshake as much as it measures the database. At 1500ms that handshake occasionally lost the
  // race and the probe answered 503 while the database was healthy - a probe that measures the
  // handshake, and one that flaps until people ignore it. Five seconds covers a cold handshake and
  // still bounds the check.
  const deadline = new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error('timeout')), 5000));
  try {
    await Promise.race([getDbPool().query('select 1'), deadline]);
    checks.database = 'ok';
  } catch {
    checks.database = 'unavailable';
    ready = false;
  }
  return { ready, checks };
}

/**
 * The routes, in the order server.ts mounts them. Signed webhooks come first
 * because they read the raw bytes themselves, before any JSON parsing.
 */
const routes: Array<{ method: 'GET' | 'POST' | 'ALL'; pattern: RegExp; handler: Handler }> = [
  {
    method: 'POST',
    pattern: /^\/api\/webhooks\/resend$/,
    handler: (req, res) => {
      const result = handleResendWebhook(req.rawBody, req.headers);
      json(res, result.status, result.body);
    },
  },
  {
    method: 'ALL',
    pattern: /^\/api\/webhooks\/meta$/,
    handler: async (req, res) => {
      if (req.method !== 'POST' && req.method !== 'GET') {
        json(res, 405, { error: 'GET or POST required.' });
        return;
      }
      const result = await handleMetaWebhook({ method: req.method, query: req.query, rawBody: req.rawBody, headers: req.headers });
      if (req.method === 'GET' && result.status === 200 && typeof result.body === 'string') {
        res.status(200).type('text').send(result.body);
        return;
      }
      json(res, result.status, result.body);
    },
  },
  {
    method: 'POST',
    pattern: /^\/api\/social\/data-deletion$/,
    handler: async (req, res) => {
      await socialDataDeletionHandler(req as never, res as never);
    },
  },
  {
    method: 'POST',
    pattern: /^\/api\/webhooks\/telegram$/,
    handler: async (req, res) => {
      const result = await handleTelegramWebhook({
        accountId: req.query.account ?? '',
        secret: req.get('x-telegram-bot-api-secret-token'),
        body: req.body,
      });
      json(res, result.status, result.body);
    },
  },
  { method: 'GET', pattern: /^\/api\/health$/, handler: (_req, res) => void json(res, 200, HEALTH_BODY) },
  {
    method: 'GET',
    pattern: /^\/api\/ready$/,
    handler: async (_req, res) => {
      const started = Date.now();
      const outcome = await checkReadiness();
      observe('crm_ready_duration_seconds', (Date.now() - started) / 1000);
      increment('crm_ready_checks_total', { outcome: outcome.ready ? 'ready' : 'unready' });
      json(res, outcome.ready ? 200 : 503, outcome);
    },
  },
  {
    method: 'GET',
    pattern: /^\/api\/metrics$/,
    handler: (req, res) => {
      // There is no loopback caller on Workers, so an unset METRICS_TOKEN means
      // no access rather than open access. That is stricter than Express, on purpose.
      const token = String(process.env.METRICS_TOKEN ?? '');
      const authorization = req.get('authorization');
      const loopback = /^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress);
      const allowed = token ? safeEqual(authorization, `Bearer ${token}`) : loopback;
      if (!allowed) {
        json(res, 401, { error: 'Authentication required.' });
        return;
      }
      res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
      res.send(renderPrometheus());
    },
  },
  { method: 'GET', pattern: /^\/api\/v1\/openapi\.json$/, handler: (_req, res) => void json(res, 200, OPENAPI_SPEC) },
  {
    method: 'POST',
    pattern: /^\/api\/sheets\/fetch$/,
    handler: async (req, res) => {
      const result = await handleSheetsFetch(req.body, req.headers);
      json(res, result.status, result.body);
    },
  },
  {
    method: 'GET',
    pattern: /^\/api\/db\/website-pricing-public$/,
    handler: async (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const result = await handlePublicWebsitePricing();
      json(res, result.status, result.body);
    },
  },
  {
    method: 'ALL',
    pattern: /^\/api\/db\/([^/]+)$/,
    handler: async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      if (req.method !== 'POST') {
        json(res, 405, { error: 'Use POST.' });
        return;
      }
      const action = req.params.action;
      const requestStartedAt = Date.now();
      const result = await handleDbAction(action, req.body, req.headers);
      res.setHeader('Server-Timing', `dbapi;dur=${Math.max(0, Date.now() - requestStartedAt)}`);
      observe('crm_api_duration_seconds', (Date.now() - requestStartedAt) / 1000, { action });
      increment('crm_api_requests_total', { action, status: statusClass(result.status) });
      if (result.status === 401 || result.status === 403) {
        increment('crm_auth_failures_total', { reason: result.status === 401 ? 'unauthenticated' : 'forbidden' });
      }
      if (result.status >= 500) increment('crm_db_errors_total', { action });
      json(res, result.status, result.body);
    },
  },
  {
    method: 'ALL',
    pattern: /^\/api\/channels\/feed$/,
    handler: async (req, res) => {
      await channelFeedHandler(req as never, res as never);
    },
  },
  {
    method: 'GET',
    pattern: /^\/api\/social\/oauth$/,
    handler: async (req, res) => {
      await socialOauthHandler(req as never, res as never);
    },
  },
  {
    method: 'ALL',
    pattern: /^\/api\/cron\/social$/,
    handler: async (req, res) => {
      await socialCronHandler(req as never, res as never);
    },
  },
  {
    method: 'POST',
    pattern: /^\/api\/email\/send$/,
    handler: async (req, res) => {
      const result = await handleEmailSend(req.body, req.headers);
      json(res, result.status, result.body);
    },
  },
];

function match(method: string, pathname: string): { handler: Handler; params: Record<string, string> } | null {
  for (const route of routes) {
    if (route.method !== 'ALL' && route.method !== method) continue;
    const found = route.pattern.exec(pathname);
    if (!found) continue;
    return { handler: route.handler, params: found[1] ? { action: found[1] } : {} };
  }
  return null;
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContextLike): Promise<Response> {
    const url = new URL(request.url);

    if (!url.pathname.startsWith('/api/')) {
      // An asset, or the document for a client route. Three outcomes, and the middle
      // one is the reason this branch exists:
      const asset = await env.ASSETS.fetch(request);
      if (asset.status !== 404) return asset;
      // A missing file under /assets/ stays a 404. Answering it with the document is
      // what makes a stale chunk look like "Failed to fetch dynamically imported
      // module" in the browser, and it hides a real deploy problem behind a page that
      // half-loads. Anything that is not asking for a document gets the 404 too.
      const wantsDocument = (request.headers.get('accept') ?? '').includes('text/html');
      if (url.pathname.startsWith('/assets/') || !wantsDocument) return asset;
      // A navigation to a client route: serve the SPA document. It is fetched at the root
      // rather than at /index.html, because the asset layer redirects /index.html to / - the
      // visitor would land on the root and lose the route they asked for. If even the document
      // is missing, the original 404 is the honest answer.
      const document = await env.ASSETS.fetch(new Request(new URL('/', url), request));
      return document.status === 404 ? asset : document;
    }

    const route = match(request.method, url.pathname);
    if (!route) {
      // An unknown /api/* path is a 404, never the SPA. Answering with index.html
      // would make a wrong request look like a page that worked.
      return new Response(JSON.stringify({ error: 'Not found.' }), {
        status: 404,
        headers: { 'content-type': 'application/json; charset=utf-8', 'x-robots-tag': 'noindex, nofollow' },
      });
    }

    const rawBody = await readBody(request);
    const req = createRequestShim(request, url, rawBody);
    req.params = route.params;
    if (rawBody && (request.headers.get('content-type') ?? '').includes('application/json')) {
      try {
        req.body = JSON.parse(rawBody);
      } catch {
        return new Response(JSON.stringify({ error: 'Malformed JSON body.' }), {
          status: 400,
          headers: { 'content-type': 'application/json; charset=utf-8' },
        });
      }
    } else if (rawBody) {
      // Webhooks read the exact bytes; Buffer is available under nodejs_compat.
      req.body = Buffer.from(rawBody, 'utf8');
    }

    const res = createResponseShim();
    // Every database client this request opens belongs to this request, and is closed once the
    // handler is done with it. Reusing one across requests is what the runtime refuses.
    const response = await runWithRequestDbPool(async ({ close }) => {
      try {
        await route.handler(req, res);
      } catch (error) {
        console.error('api handler failed', url.pathname, error instanceof Error ? error.message : String(error));
        if (!res.headersSent) {
          return new Response(JSON.stringify({ error: 'The request could not be completed.' }), {
            status: 500,
            headers: { 'content-type': 'application/json; charset=utf-8', 'x-robots-tag': 'noindex, nofollow' },
          });
        }
      }
      // The reply is already built, so the sockets close after it is on its way rather than
      // holding it. The scope closes them again on the way out, which is a no-op by then.
      if (ctx) ctx.waitUntil(close());
      return res.toResponse();
    });
    // Every API response stays out of search indexes, as the Express host does.
    if (!response.headers.has('x-robots-tag')) {
      const headers = new Headers(response.headers);
      headers.set('x-robots-tag', 'noindex, nofollow');
      return new Response(response.body, { status: response.status, headers });
    }
    return response;
  },
};
