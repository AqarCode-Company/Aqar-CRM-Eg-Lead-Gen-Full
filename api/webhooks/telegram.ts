import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleTelegramWebhook } from '../_lib/telegramChatbot.js';
import { sendJson } from '../_lib/http.js';

export default async function handler(req: IncomingMessage & { body?: unknown }, res: ServerResponse) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST required.' });
  const url = new URL(req.url ?? '/', 'https://placeholder.invalid');
  const accountId = url.searchParams.get('account') ?? '';
  const header = req.headers['x-telegram-bot-api-secret-token'];
  const secret = typeof header === 'string' ? header : '';
  if (!accountId || !secret) return sendJson(res, 401, { error: 'Webhook verification failed.' });
  let body = req.body;
  try {
    if (Buffer.isBuffer(body) || typeof body === 'string') body = JSON.parse(body.toString());
    if (body === undefined) {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const input of req) {
        const chunk = Buffer.from(input);
        size += chunk.length;
        if (size > 512 * 1024) return sendJson(res, 413, { error: 'Webhook too large.' });
        chunks.push(chunk);
      }
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    }
  } catch { return sendJson(res, 400, { error: 'Invalid JSON.' }); }
  const result = await handleTelegramWebhook({ accountId, secret, body });
  return sendJson(res, result.status, result.body);
}
