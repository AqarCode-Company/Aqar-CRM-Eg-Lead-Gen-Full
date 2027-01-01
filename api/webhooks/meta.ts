import type { IncomingMessage, ServerResponse } from 'http';
import { handleMetaWebhook } from '../_lib/socialWebhooks.js';
import { handleTelegramWebhook } from '../_lib/telegramChatbot.js';
import { sendJson } from '../_lib/http.js';
import { enforceIpRateLimit } from '../_lib/ipRateLimit.js';

// Signed callbacks must be read as their original bounded bytes, not pre-parsed JSON.
export const config = { api: { bodyParser: false } };

/** Read the stream before touching Vercel's lazy body parser. Never reserialize signed JSON. */
async function readRawBody(req: IncomingMessage & { body?: unknown }): Promise<string | null> {
  const body = Object.getOwnPropertyDescriptor(req, 'body')?.value;
  if (typeof body === 'string' || Buffer.isBuffer(body)) {
    return Buffer.byteLength(body) <= 2 * 1024 * 1024 ? body.toString() : null;
  }
  const chunks: Buffer[] = [];
  let bytes = 0;
  try {
    for await (const part of req) {
      const chunk = Buffer.isBuffer(part) ? part : Buffer.from(part);
      bytes += chunk.length;
      if (bytes > 2 * 1024 * 1024) return null;
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  } catch { return ''; }
}

export default async function handler(req: IncomingMessage & { body?: unknown; query?: Record<string, string | string[]> }, res: ServerResponse) {
  if (!(await enforceIpRateLimit(req, res, 'api-webhook-meta', 300, 60))) return;
  const url = new URL(req.url ?? '/', 'https://placeholder.invalid');
  const query: Record<string, string | string[]> = { ...(req.query ?? {}) };
  url.searchParams.forEach((value, key) => {
    query[key] = value;
  });
  const method = (req.method ?? 'GET').toUpperCase();
  // Telegram posts to /api/webhooks/telegram, which vercel.json rewrites here so the deploy stays
  // inside the function budget. It always carries its own secret header; Meta never sends one.
  const telegramSecret = req.headers['x-telegram-bot-api-secret-token'];
  if (typeof telegramSecret === 'string' && telegramSecret.length > 0) {
    if (method !== 'POST') return sendJson(res, 405, { error: 'POST required.' });
    const accountId = typeof query.account === 'string' ? query.account : '';
    if (!accountId) return sendJson(res, 401, { error: 'Webhook verification failed.' });
    const raw = await readRawBody(req);
    if (raw === null) return sendJson(res, 413, { error: 'Webhook too large.' });
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return sendJson(res, 400, { error: 'Invalid JSON.' }); }
    const result = await handleTelegramWebhook({ accountId, secret: telegramSecret, body });
    return sendJson(res, result.status, result.body);
  }
  if (method !== 'POST' && method !== 'GET') return sendJson(res, 405, { error: 'GET or POST required.' });
  const raw = method === 'POST' ? await readRawBody(req) : '';
  if (raw === null) return sendJson(res, 413, { error: 'Webhook too large.' });
  const result = await handleMetaWebhook({
    method,
    query,
    rawBody: raw,
    headers: req.headers as Record<string, string | string[] | undefined>,
  });
  // Meta's handshake expects the challenge back as plain text, not JSON.
  if (method === 'GET' && result.status === 200 && typeof result.body === 'string') {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(result.body);
    return;
  }
  sendJson(res, result.status, result.body);
}
