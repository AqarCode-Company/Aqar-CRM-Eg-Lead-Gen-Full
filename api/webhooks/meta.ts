import type { IncomingMessage, ServerResponse } from 'http';
import { handleMetaWebhook } from '../_lib/socialWebhooks.js';
import { sendJson } from '../_lib/http.js';

/** Raw body is required: Meta signs the exact bytes it sent. */
async function readRawBody(req: IncomingMessage & { body?: unknown }): Promise<string> {
  const pre = (req as { body?: unknown }).body;
  if (typeof pre === 'string') return pre;
  if (Buffer.isBuffer(pre)) return pre.toString('utf8');
  if (pre && typeof pre === 'object') return JSON.stringify(pre);
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => resolve(raw));
    req.on('error', () => resolve(''));
  });
}

export default async function handler(req: IncomingMessage & { body?: unknown; query?: Record<string, string | string[]> }, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'https://placeholder.invalid');
  const query: Record<string, string | string[]> = { ...(req.query ?? {}) };
  url.searchParams.forEach((value, key) => {
    query[key] = value;
  });
  const method = (req.method ?? 'GET').toUpperCase();
  const raw = method === 'POST' ? await readRawBody(req) : '';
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
