import { createServer as createHttpServer } from 'node:http';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const OPENAPI_SPEC = {
  openapi: '3.1.0',
  info: {
    title: 'AqarCode CRM API',
    version: '1.0.0',
    description:
      'Multi-Sector Lead & Customer Relationship Management REST API backed by Firebase Firestore & Firebase Auth.',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'AqarCode Personal API Token (aqc_...)',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string' },
              message_ar: { type: 'string' },
              message_en: { type: 'string' },
              field: { type: 'string' },
            },
            required: ['code', 'message_ar', 'message_en'],
          },
        },
      },
      Company: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          nameAr: { type: 'string', nullable: true, maxLength: 200 },
          nameEn: { type: 'string', nullable: true, maxLength: 200 },
          sectorId: { type: 'string' },
          countryId: { type: 'string' },
          governorateId: { type: 'string', nullable: true },
          cityId: { type: 'string', nullable: true },
          propertyType: { type: 'string', nullable: true },
          roomCount: { type: 'integer', nullable: true },
          phone: { type: 'string', nullable: true },
          phoneE164: { type: 'string', nullable: true },
          websiteStatus: {
            type: 'string',
            enum: ['none', 'outdated', 'active', 'ota_only', 'unknown'],
          },
          currentStageCode: { type: 'string', nullable: true },
        },
      },
      Contact: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          companyId: { type: 'string' },
          fullName: { type: 'string', maxLength: 160 },
          jobTitle: { type: 'string', nullable: true },
          phoneE164: { type: 'string', nullable: true },
          email: { type: 'string', nullable: true },
          hasWhatsapp: { type: 'boolean' },
          preferredLanguage: { type: 'string', enum: ['ar', 'en'] },
          isPrimary: { type: 'boolean' },
        },
      },
      Opportunity: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          companyId: { type: 'string' },
          sectorId: { type: 'string' },
          title: { type: 'string' },
          stageCode: { type: 'string' },
          status: { type: 'string', enum: ['open', 'won', 'lost', 'deferred'] },
          estimatedValue: { type: 'number', nullable: true },
          currency: { type: 'string', nullable: true },
          lostReason: { type: 'string', nullable: true },
          deferredUntil: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      Activity: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          companyId: { type: 'string' },
          type: {
            type: 'string',
            enum: ['call', 'whatsapp', 'email', 'meeting', 'visit', 'note', 'task', 'stage_change'],
          },
          summary: { type: 'string' },
          outcome: { type: 'string', nullable: true },
          occurredAt: { type: 'string', format: 'date-time' },
          dueAt: { type: 'string', format: 'date-time', nullable: true },
          isCompleted: { type: 'boolean' },
        },
      },
    },
  },
  security: [{ BearerAuth: [] }],
  paths: {
    '/companies': {
      get: { summary: 'List paginated companies with filters', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create a company (idempotent)', responses: { '201': { description: 'Created' } } },
    },
    '/companies/{id}': {
      get: { summary: 'Get company workspace details', responses: { '200': { description: 'OK' } } },
      patch: { summary: 'Update company record', responses: { '200': { description: 'Updated' } } },
      delete: { summary: 'Soft delete company', responses: { '200': { description: 'Archived' } } },
    },
    '/companies/{id}/contacts': {
      get: { summary: 'List company contacts', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Add contact to company', responses: { '201': { description: 'Created' } } },
    },
    '/companies/{id}/activities': {
      get: { summary: 'List company activity timeline', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Log activity or follow-up', responses: { '201': { description: 'Created' } } },
    },
    '/opportunities': {
      get: { summary: 'List sales opportunities', responses: { '200': { description: 'OK' } } },
      post: { summary: 'Create opportunity', responses: { '201': { description: 'Created' } } },
    },
    '/opportunities/{id}': {
      patch: { summary: 'Transition opportunity stage or update fields', responses: { '200': { description: 'Updated' } } },
    },
    '/regions': { get: { summary: 'List countries and regions', responses: { '200': { description: 'OK' } } } },
    '/sectors': { get: { summary: 'List business sectors', responses: { '200': { description: 'OK' } } } },
    '/pipeline-stages': { get: { summary: 'List configurable pipeline stages', responses: { '200': { description: 'OK' } } } },
    '/imports': { post: { summary: 'Execute spreadsheet import batch', responses: { '201': { description: 'Created' } } } },
    '/imports/{id}/undo': { post: { summary: 'Safely undo an import batch', responses: { '200': { description: 'Undone' } } } },
    '/audit': { get: { summary: 'Query immutable audit log', responses: { '200': { description: 'OK' } } } },
    '/emails/send': { post: { summary: 'Send direct outreach email or return client handoff mode', responses: { '200': { description: 'OK' } } } },
    '/export': { get: { summary: 'Export CSV/XLSX dataset', responses: { '200': { description: 'OK' } } } },
    '/search': { get: { summary: 'Arabic-normalized search across companies', responses: { '200': { description: 'OK' } } } },
    '/openapi.json': { get: { summary: 'OpenAPI 3.1 Specification', responses: { '200': { description: 'OK' } } } },
  },
};

function parseGoogleSheetsUrl(rawUrl: string): { spreadsheetId: string; gid: string } | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'docs.google.com') {
      return null;
    }
    const match = parsed.pathname.match(/^\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (!match) return null;
    const spreadsheetId = match[1];
    let gid = parsed.searchParams.get('gid') ?? '0';
    if (parsed.hash && parsed.hash.includes('gid=')) {
      const hashMatch = parsed.hash.match(/gid=(\d+)/);
      if (hashMatch) gid = hashMatch[1];
    }
    if (!/^\d+$/.test(gid)) gid = '0';
    return { spreadsheetId, gid };
  } catch {
    return null;
  }
}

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
    res.json({ status: 'ok', service: 'aqarcode-crm' });
  });

  app.get('/api/v1/openapi.json', (_req, res) => {
    res.json(OPENAPI_SPEC);
  });

  // Safe public Google Sheets CSV proxy (prevents browser CORS issues & blocks SSRF)
  app.post('/api/sheets/fetch', async (req, res) => {
    try {
      const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
      const parsed = parseGoogleSheetsUrl(rawUrl);
      if (!parsed) {
        res.status(400).json({
          error: 'Invalid Google Sheets URL. Expected https://docs.google.com/spreadsheets/d/...',
        });
        return;
      }

      const exportUrl = `https://docs.google.com/spreadsheets/d/${parsed.spreadsheetId}/export?format=csv&gid=${parsed.gid}`;
      const response = await fetch(exportUrl, {
        headers: { 'User-Agent': 'AqarCode-CRM/1.0' },
        redirect: 'follow',
      });

      if (!response.ok) {
        res.status(422).json({
          error: `Could not read public Google Sheet (HTTP ${response.status}). Make sure sharing is set to "Anyone with the link can view".`,
        });
        return;
      }

      const contentType = response.headers.get('content-type') || '';
      const text = await response.text();
      if (contentType.includes('text/html') || text.trim().startsWith('<!DOCTYPE html')) {
        res.status(422).json({
          error:
            'The Google Sheet appears private or requires sign-in. Set sharing to "Anyone with the link" as Viewer.',
        });
        return;
      }

      res.json({
        title: `GoogleSheet_${parsed.spreadsheetId.slice(0, 8)}`,
        csv: text,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to fetch Google Sheet',
      });
    }
  });

  // Direct CRM email delivery via Resend when configured, or explicit client handoff
  app.post('/api/email/send', async (req, res) => {
    try {
      const to = typeof req.body?.to === 'string' ? req.body.to.trim() : '';
      const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
      const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
      const replyTo = typeof req.body?.replyTo === 'string' ? req.body.replyTo.trim() : '';

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(to)) {
        res.status(400).json({ error: 'A valid recipient email address is required.' });
        return;
      }
      if (!subject || subject.length > 250) {
        res.status(400).json({ error: 'Email subject is required (max 250 characters).' });
        return;
      }
      if (!body || body.length > 10000) {
        res.status(400).json({ error: 'Email body is required (max 10000 characters).' });
        return;
      }
      if (replyTo && !emailRegex.test(replyTo)) {
        res.status(400).json({ error: 'Invalid reply-to email address.' });
        return;
      }

      const apiKey = process.env.RESEND_API_KEY?.trim();
      if (!apiKey) {
        res.json({
          sent: false,
          mode: 'client_handoff',
          message:
            'Server email relay (RESEND_API_KEY) is not configured. Using mailto client handoff + CRM activity logging.',
        });
        return;
      }

      const fromAddress =
        process.env.EMAIL_FROM?.trim() || 'AqarCode CRM <onboarding@resend.dev>';

      const resendResp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [to],
          subject,
          text: body,
          ...(replyTo ? { reply_to: replyTo } : {}),
        }),
      });

      const resendPayload = (await resendResp.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
      };

      if (!resendResp.ok) {
        res.status(502).json({
          error:
            resendPayload.message ||
            `Email provider rejected delivery (HTTP ${resendResp.status}).`,
        });
        return;
      }

      res.json({
        sent: true,
        mode: 'resend',
        id: resendPayload.id ?? null,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to send email',
      });
    }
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
