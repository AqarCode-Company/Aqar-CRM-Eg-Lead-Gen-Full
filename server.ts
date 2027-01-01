import { handleMetaWebhook } from './api/_lib/socialWebhooks';
import { handleTelegramWebhook } from './api/_lib/telegramChatbot';
import 'dotenv/config';
import express, { type ErrorRequestHandler } from 'express';
import { HEALTH_BODY, handleEmailSend, handleSheetsFetch } from './api/_lib/apiHandlers';
import { increment, observe, renderPrometheus, statusClass } from './api/_lib/metrics';
import { handleResendWebhook } from './api/_lib/webhooks';
import { OPENAPI_SPEC } from './api/_lib/openapiSpec';
import { closeDbPool, getDbPool, handleDbAction, handlePublicWebsitePricing } from './api/_lib/db';
import { safeEqual } from './api/_lib/secretBox';
import { rateLimit } from './api/_lib/rateLimit';
import { enforceIpRateLimit } from './api/_lib/ipRateLimit';
import channelFeedHandler from './api/channels/feed';
import socialCronHandler from './api/cron/social';
import socialDataDeletionHandler from './api/social/data-deletion';
import socialOauthHandler from './api/social/oauth';

/** A bounded dependency check for /api/ready. Says which dependency answered, nothing more. */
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

function startServer() {
  const app = express();
  const PORT = 3000;

  // Shared IP-level ingress limits run before raw-body parsing and authentication, so invalid
  // credentials and signed callback endpoints are bounded consistently with Vercel functions.
  app.use('/api', async (req, res, next) => {
    const path = new URL(req.originalUrl, 'http://localhost').pathname.replace(/^\/api/, '') || '/';
    const policies: Array<{ match: RegExp; action: string; max: number; windowSeconds: number }> = [
      { match: /^\/db(?:\/|$)/, action: 'api-db', max: 300, windowSeconds: 60 },
      { match: /^\/email\/send$/, action: 'api-email-send', max: 30, windowSeconds: 60 },
      { match: /^\/sheets\/fetch$/, action: 'api-sheets-fetch', max: 30, windowSeconds: 60 },
      { match: /^\/channels\/feed$/, action: 'api-channel-feed', max: 60, windowSeconds: 60 },
      { match: /^\/webhooks\/(?:meta|telegram)$/, action: 'api-webhook-meta', max: 300, windowSeconds: 60 },
      { match: /^\/webhooks\/resend$/, action: 'api-webhook-resend', max: 300, windowSeconds: 60 },
      { match: /^\/social\/oauth$/, action: 'api-social-oauth', max: 20, windowSeconds: 60 },
      { match: /^\/social\/data-deletion$/, action: 'api-social-data-deletion', max: 60, windowSeconds: 60 },
      { match: /^\/cron\/social$/, action: 'api-cron-social', max: 30, windowSeconds: 60 },
      { match: /^\/health$/, action: 'api-health', max: 120, windowSeconds: 60 },
      { match: /^\/v1\/openapi\.json$/, action: 'api-v1-openapi', max: 120, windowSeconds: 60 },
    ];
    const policy = policies.find((candidate) => candidate.match.test(path)) ??
      { action: 'api-global', max: 600, windowSeconds: 60 };
    if (await enforceIpRateLimit(req, res, policy.action, policy.max, policy.windowSeconds)) next();
  });

  // Resend webhooks are signed over the exact raw bytes, so this route must run
  // before the JSON body parser touches the request.
  app.post('/api/webhooks/resend', express.raw({ type: '*/*', limit: '256kb' }), (req, res) => {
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

  app.use(express.json({ limit: '8mb' }));

  // An API response is never a search result.
  app.use((_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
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

  // POST only, and any other method is told so, as the Vercel adapter does.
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

  // Body-parser failures are untrusted ingress errors. Keep their response shape stable and
  // never echo parser messages, request fragments or framework details to an anonymous caller.
  const requestBodyErrorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
    if (res.headersSent) return;
    const candidate = error && typeof error === 'object'
      ? error as { status?: unknown; type?: unknown; name?: unknown }
      : {};
    const tooLarge = candidate.status === 413 || candidate.type === 'entity.too.large';
    const invalidBody = candidate.type === 'entity.parse.failed' || candidate.type === 'request.aborted';
    if (!tooLarge && !invalidBody) {
      console.error('Unhandled API request error.', typeof candidate.name === 'string' ? candidate.name : 'unknown');
      res.status(500).json({ error: 'The request could not be completed. Please try again later.' });
      return;
    }
    console.error('HTTP request body rejected.', tooLarge ? 'too_large' : 'invalid');
    res.status(tooLarge ? 413 : 400).json({
      error: tooLarge ? 'Request body is too large.' : 'Invalid request body.',
    });
  };
  app.use(requestBodyErrorHandler);

  // The screens are the applications under apps/. This process answers the API and nothing else.
  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });

  const shutdown = async () => {
    await closeDbPool().catch(() => undefined);
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AqarCode CRM API listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
