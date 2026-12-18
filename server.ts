import { handleMetaWebhook } from './api/_lib/socialWebhooks';
import { handleTelegramWebhook } from './api/_lib/telegramChatbot';
import 'dotenv/config';
import { createServer as createHttpServer } from 'node:http';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { HEALTH_BODY, handleEmailSend, handleSheetsFetch } from './api/_lib/apiHandlers';
import { handleResendWebhook } from './api/_lib/webhooks';
import { OPENAPI_SPEC } from './api/_lib/openapiSpec';
import { closeDbPool, handleDbAction, handlePublicWebsitePricing } from './api/_lib/db';
import channelFeedHandler from './api/channels/feed';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);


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

  app.use(express.json({ limit: '2mb' }));

  // Private noindex header across application
  app.use((_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  app.post('/api/webhooks/telegram', async (req, res) => {
    const result = await handleTelegramWebhook({ accountId: typeof req.query.account === 'string' ? req.query.account : '',
      secret: req.get('x-telegram-bot-api-secret-token') ?? '', body: req.body });
    res.status(result.status).json(result.body);
  });

  app.get('/api/health', (_req, res) => {
    res.json(HEALTH_BODY);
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
    const result = await handleDbAction(req.params.action, req.body, req.headers);
    res.status(result.status).json(result.body);
  });

  // The feed a property pastes into a channel, and the scheduled pull. Served here so the same
  // address works in local development; in production the file under api/ is the function.
  app.all('/api/channels/feed', (req, res) => {
    void channelFeedHandler(req, res);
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
    app.get('*', (_req, res) => {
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
