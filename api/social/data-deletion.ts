import type { IncomingMessage, ServerResponse } from 'http';
import { randomUUID } from 'node:crypto';
import { getDbPool } from '../_lib/db.js';
import { sendJson } from '../_lib/http.js';
import { enforceIpRateLimit } from '../_lib/ipRateLimit.js';

// Signed callbacks must be read as their original bounded bytes, not pre-parsed JSON.
export const config = { api: { bodyParser: false } };
import {
  confirmationFor,
  newConfirmationCode,
  readSignedRequest,
  signedRequestFromBody,
} from '../_lib/socialDataDeletion.js';

/**
 * Meta's Data Deletion Request Callback.
 *
 * Meta posts a signed_request when someone removes the app. The signature is checked before
 * anything inside the body is read; a request that does not match is refused and nothing is stored.
 * A good one is recorded with the code we hand back, so the person can quote it and we can answer
 * for the request later.
 */
const MAX_BODY_BYTES = 2 * 1024 * 1024;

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
    req.on('data', (chunk: Buffer) => {
      if (overflow) return; // drain without storing
      bytes += chunk.length;
      if (bytes > MAX_BODY_BYTES) {
        overflow = true;
        chunks.length = 0;
        return;
      }
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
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
  if (!(await enforceIpRateLimit(req, res, 'api-social-data-deletion', 60, 60))) return;
  const method = (req.method ?? 'GET').toUpperCase();
  if (method !== 'POST') {
    sendJson(res, 405, { error: 'Meta posts here.' });
    return;
  }
  const secret = process.env.META_APP_SECRET ?? '';
  if (!secret) {
    sendJson(res, 503, { error: 'META_APP_SECRET is not set; nothing is accepted.' });
    return;
  }
  const raw = await readRawBody(req);
  if (raw === null) {
    sendJson(res, 413, { error: 'Data-deletion request is too large.' });
    return;
  }
  const signed = signedRequestFromBody(raw);
  const payload = readSignedRequest(signed, secret);
  if (!payload) {
    sendJson(res, 400, { error: 'The signed_request does not verify.' });
    return;
  }
  const code = newConfirmationCode();
  const appUrl = process.env.APP_URL ?? '';
  const body = confirmationFor(appUrl, code);
  try {
    await getDbPool().query(
      `insert into crm.social_data_deletion_requests
         (id, meta_user_id, confirmation_code, status, received_at)
       values ($1, $2, $3, 'received', now())`,
      [randomUUID(), payload.user_id ?? null, code],
    );
  } catch (err) {
    // Do not expose database/provider details to an unauthenticated callback caller.
    // A retry is safe: no success response is sent unless the request was persisted.
    console.error('Meta data-deletion request could not be recorded.', err instanceof Error ? err.name : 'unknown');
    sendJson(res, 503, { error: 'The request could not be recorded. Please retry later.' });
    return;
  }
  sendJson(res, 200, body);
}
