import type { IncomingMessage, ServerResponse } from 'http';
import { handleResendWebhook } from '../_lib/webhooks.js';
import { sendJson, sendResult } from '../_lib/http.js';

/** Raw body is required: the signature covers the exact bytes Resend sent. */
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

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  if ((req.method ?? 'POST').toUpperCase() !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Resend delivers webhooks by POST.' });
    return;
  }
  const raw = await readRawBody(req);
  sendResult(
    res,
    handleResendWebhook(raw, req.headers as Record<string, string | string[] | undefined>),
  );
}
