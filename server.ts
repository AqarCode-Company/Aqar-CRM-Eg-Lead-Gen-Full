import { handleMetaWebhook } from './api/_lib/socialWebhooks';
import { handleTelegramWebhook } from './api/_lib/telegramChatbot';
import 'dotenv/config';
import { createServer as createHttpServer } from 'node:http';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { HEALTH_BODY, handleEmailSend, handleSheetsFetch } from './api/_lib/apiHandlers';
import { increment, observe, renderPrometheus, statusClass } from './api/_lib/metrics';
import { handleResendWebhook } from './api/_lib/webhooks';
import { OPENAPI_SPEC } from './api/_lib/openapiSpec';
import { closeDbPool, getDbPool, handleDbAction, handlePublicWebsitePricing } from './api/_lib/db';
import { safeEqual } from './api/_lib/secretBox';
import channelFeedHandler from './api/channels/feed';
import type { NextFunction, Request, Response } from 'express';
import socialCronHandler from './api/cron/social';
import socialDataDeletionHandler from './api/social/data-deletion';
import socialOauthHandler from './api/social/oauth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);


/** A bounded dependency check for /api/ready. Says which dependency answered, nothing more. */
async function checkReadiness(): Promise<{ ready: boolean; checks: Record<string, string> }> {
  const checks: Record<string, string> = {};
  let ready = true;
  const deadline = new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error('timeout')), 1500));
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
 * A fixed-window limiter for the routes in this process that touch the database or the filesystem.
 * The deployed adapter is serverless and every instance keeps its own window, so this is a
 * per-instance ceiling rather than a global one: enough to stop one caller hammering a route.
 */
function rateLimit(name: string, max: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (hits.size > 10_000) {
      for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
    }
    const key = req.socket.remoteAddress ?? 'unknown';
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > max) {
      increment('crm_rate_limited_total', { route: name });
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
      res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
      return;
    }
    next();
  };
}

async function startServer() {
  const app = express();
  const httpServer = createHttpServer(app);
  const PORT = 3000;

  // Resend webhooks are signed over the exact raw bytes, so this route must run
  // before the JSON body parser touches the request.
  app.post('/api/webhooks/resend', express.raw({ type: '*/*' }), (req, res) => {
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    const result = handleResendWebhook(raw, req.headers);
    res.status(result.status).json(result.body);
  });

  app.all('/api/webhooks/meta', express.raw({ type: '*/*', limit: '2mb' }), async (req, res) => {
    if (req.method !== 'POST' && req.method !== 'GET') return res.status(405).json({ error: 'GET or POST required.' });
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    const query: Record<string, string | string[] | undefined> = {};
    for (const [key, value] of Object.entries(req.query)) if (typeof value === 'string') query[key] = value;
    const result = await handleMetaWebhook({ method: req.method, query, rawBody: raw, headers: req.headers });
    if (req.method === 'GET' && result.status === 200 && typeof result.body === 'string') return res.status(200).type('text').send(result.body);
    return res.status(result.status).json(result.body);
  });

  // Meta's data-deletion callback posts a signed_request form body; it reads the raw body itself,
  // so it is mounted before the JSON parser like the other signed webhooks.
  app.post('/api/social/data-deletion', rateLimit('social-data-deletion', 30, 60_000), (req, res) => {
    // The handler is detached so Express does not wait on it; its rejection must still be observed.
    void Promise.resolve(socialDataDeletionHandler(req, res)).catch(() => {
      if (!res.headersSent) res.status(500).json({ error: 'The request could not be completed.' });
    });
  });

  app.use(express.json({ limit: '2mb' }));

  // Public legal pages may be indexed; all application routes and API responses stay private.
  // Keep this allowlist aligned with scripts/generate-public-seo.mjs and PUBLIC_PAGES in src/App.tsx.
  const indexablePublicPaths = new Set(['/privacy-policy', '/terms', '/data-deletion']);
  app.use((req, res, next) => {
    const pathname = req.path.replace(/\/+$/, '') || '/';
    if (!indexablePublicPaths.has(pathname)) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    next();
  });

  app.post('/api/webhooks/telegram', async (req, res) => {
    const result = await handleTelegramWebhook({ accountId: typeof req.query.account === 'string' ? req.query.account : '',
      secret: req.get('x-telegram-bot-api-secret-token') ?? '', body: req.body });
    res.status(result.status).json(result.body);
  });

  // Liveness: the process is up and serving. It deliberately says nothing about dependencies, so a
  // load balancer does not restart a healthy process because the database is briefly away.
  app.get('/api/health', (_req, res) => {
    res.json(HEALTH_BODY);
  });

  // Readiness: can this process serve a request that needs the database? Bounded, and it says only
  // which dependency answered, never a host, a driver message or a stack.
  app.get('/api/ready', async (_req, res) => {
    const started = process.hrtime.bigint();
    const outcome = await checkReadiness();
    observe('crm_ready_duration_seconds', Number(process.hrtime.bigint() - started) / 1e9);
    increment('crm_ready_checks_total', { outcome: outcome.ready ? 'ready' : 'unready' });
    res.status(outcome.ready ? 200 : 503).json(outcome);
  });

  // Metrics: Prometheus text. With METRICS_TOKEN set, it needs that bearer token; without it, only a
  // loopback caller may read it, which is what the local rig does and what a scraper on the same host
  // does. Never public.
  app.get('/api/metrics', (req, res) => {
    const token = process.env.METRICS_TOKEN ?? '';
    const authorization = req.get('authorization') ?? '';
    const loopback = /^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress ?? '');
    const allowed = token ? safeEqual(authorization, `Bearer ${token}`) : loopback;
    if (!allowed) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(renderPrometheus());
  });

  app.get('/api/v1/openapi.json', (_req, res) => {
    res.json(OPENAPI_SPEC);
  });

  app.post('/api/sheets/fetch', async (req, res) => {
    const result = await handleSheetsFetch(req.body, req.headers);
    res.status(result.status).json(result.body);
  });

  // PostgreSQL data API. The browser never touches the database directly; every
  // read and write is authenticated here and scoped to the caller's workspace.
  app.get('/api/db/website-pricing-public', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const result = await handlePublicWebsitePricing();
    res.status(result.status).json(result.body);
  });

  // POST only. `all` rather than `post`, because a GET on this path used to fall through to the SPA
  // and answer 200 with index.html - a request that is wrong looked like a page that worked. The
  // Vercel adapter has always answered 405 here; this makes the two adapters agree.
  app.all('/api/db/:action', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Use POST.' });
      return;
    }
    const requestStartedAt = Date.now();
    const started = process.hrtime.bigint();
    const result = await handleDbAction(req.params.action, req.body, req.headers);
    // Expose aggregate server processing time for browser waterfall attribution.
    // This contains no user identifiers, query text, or business data.
    res.setHeader('Server-Timing', `dbapi;dur=${Math.max(0, Date.now() - requestStartedAt)}`);
    observe('crm_api_duration_seconds', Number(process.hrtime.bigint() - started) / 1e9, {
      action: req.params.action,
    });
    increment('crm_api_requests_total', { action: req.params.action, status: statusClass(result.status) });
    if (result.status === 401 || result.status === 403) {
      increment('crm_auth_failures_total', { reason: result.status === 401 ? 'unauthenticated' : 'forbidden' });
    }
    if (result.status >= 500) increment('crm_db_errors_total', { action: req.params.action });
    res.status(result.status).json(result.body);
  });

  // The feed a property pastes into a channel, and the scheduled pull. Served here so the same
  // address works in local development; in production the file under api/ is the function.
  app.all('/api/channels/feed', rateLimit('channels-feed', 120, 60_000), (req, res) => {
    void channelFeedHandler(req, res);
  });

  // Parity with the Vercel functions: the same routes exist on both hosts. /api/ready and
  // /api/metrics stay Express-only operational endpoints.
  app.get('/api/social/oauth', rateLimit('social-oauth', 60, 60_000), (req, res) => {
    void Promise.resolve(socialOauthHandler(req, res)).catch(() => {
      if (!res.headersSent) res.status(500).json({ error: 'The request could not be completed.' });
    });
  });
  app.all('/api/cron/social', rateLimit('social-cron', 30, 60_000), (req, res) => {
    void Promise.resolve(socialCronHandler(req, res)).catch(() => {
      if (!res.headersSent) res.status(500).json({ error: 'The request could not be completed.' });
    });
  });

  app.post('/api/email/send', async (req, res) => {
    const result = await handleEmailSend(req.body, req.headers);
    res.status(result.status).json(result.body);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: { server: httpServer } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', rateLimit('spa', 600, 60_000), (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const shutdown = async () => {
    await closeDbPool().catch(() => undefined);
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`AqarCode CRM server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
