import { createServer as createHttpServer } from 'node:http';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { HEALTH_BODY, handleEmailSend, handleSheetsFetch } from './src/server/apiHandlers';
import { OPENAPI_SPEC } from './src/server/openapiSpec';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);


async function startServer() {
  const app = express();
  const httpServer = createHttpServer(app);
  const PORT = 3000;

  app.use(express.json({ limit: '2mb' }));

  // Private noindex header across application
  app.use((_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json(HEALTH_BODY);
  });

  app.get('/api/v1/openapi.json', (_req, res) => {
    res.json(OPENAPI_SPEC);
  });

  app.post('/api/sheets/fetch', async (req, res) => {
    const result = await handleSheetsFetch(req.body);
    res.status(result.status).json(result.body);
  });

  app.post('/api/email/send', async (req, res) => {
    const result = await handleEmailSend(req.body);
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

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`AqarCode CRM server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
