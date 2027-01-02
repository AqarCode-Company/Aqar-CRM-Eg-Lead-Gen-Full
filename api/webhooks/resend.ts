import type { IncomingMessage, ServerResponse } from 'http';
import { handleResendWebhook } from '../_lib/webhooks.js';
import { sendJson, sendResult } from '../_lib/http.js';
import { enforceIpRateLimit } from '../_lib/ipRateLimit.js';

// Signed callbacks must be read as their original bounded bytes, not pre-parsed JSON.
export const config = { api: { bodyParser: false } };

/** Bound unauthenticated ingress before signature verification or JSON parsing. */
const MAX_BODY_BYTES = 256 * 1024;

/** Raw body is required: the signature covers the exact bytes Resend sent. */
export async function readRawBody(req: IncomingMessage & { body?: unknown }): Promise<string | null> {
  const pre = (req as { body?: unknown }).body;
  if (typeof pre === 'string') return Buffer.byteLength(pre, 'utf8') <= MAX_BODY_BYTES ? pre : null;
  if (Buffer.isBuffer(pre)) return pre.byteLength <= MAX_BODY_BYTES ? pre.toString('utf8') : null;
  if (pre && typeof pre === 'object') {
    const serialized = JSON.stringify(pre);
    return serialized !== undefined && Buffer.byteLength(serialized, 'utf8') <= MAX_BODY_BYTES ? serialized : null;
  }
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let bytes = 0;
    let overflow = false;
    req.on('data', (chunk: Buffer | string) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += buffer.byteLength;
      if (bytes > MAX_BODY_BYTES) {
        overflow = true;
        chunks.length = 0;
        return;
      }
      if (!overflow) chunks.push(buffer);
    });
    req.on('end', () => resolve(overflow ? null : Buffer.concat(chunks).toString('utf8')));
    req.on('aborted', () => resolve(null));
    req.on('error', () => resolve(null));
  });
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  if (!(await enforceIpRateLimit(req, res, 'api-webhook-resend', 300, 60))) return;
  if ((req.method ?? 'POST').toUpperCase() !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Resend delivers webhooks by POST.' });
    return;
  }
  const raw = await readRawBody(req);
  if (raw === null) {
    sendJson(res, 413, { error: 'Webhook too large.' });
    return;
  }
  sendResult(
    res,
    handleResendWebhook(raw, req.headers as Record<string, string | string[] | undefined>),
  );
}
