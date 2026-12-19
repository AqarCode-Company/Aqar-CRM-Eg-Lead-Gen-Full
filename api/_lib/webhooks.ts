import { createHmac, timingSafeEqual } from 'node:crypto';
import type { ApiResult } from './apiHandlers.js';

/**
 * Resend signs webhooks with Svix. The secret is `whsec_<base64 key>`, and the
 * signed content is `<svix-id>.<svix-timestamp>.<raw body>`, HMAC-SHA256, base64.
 * Anything that fails this check is not from Resend and is refused.
 */
const TOLERANCE_SECONDS = 5 * 60;

export interface ResendEvent {
  type?: string;
  created_at?: string;
  data?: {
    email_id?: string;
    to?: string[] | string;
    from?: string;
    subject?: string;
    bounce?: { message?: string; type?: string };
  };
}

function decodeSecret(secret: string): Buffer | null {
  const trimmed = secret.trim();
  const raw = trimmed.startsWith('whsec_') ? trimmed.slice('whsec_'.length) : trimmed;
  // Svix/Resend signing secrets are a base64-encoded 32-byte key. Buffer.from()
  // silently ignores malformed base64 characters and accepts an empty key, which would
  // make a misconfigured endpoint verifiable with a publicly reproducible HMAC.
  if (!raw || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(raw)) {
    return null;
  }
  try {
    const key = Buffer.from(raw, 'base64');
    return key.length === 32 && key.toString('base64') === raw ? key : null;
  } catch {
    return null;
  }
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function verifyResendSignature(
  rawBody: string,
  headers: Record<string, string | string[] | undefined>,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): { ok: boolean; reason?: string } {
  const get = (name: string): string => {
    const value = headers[name];
    return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
  };

  const id = get('svix-id');
  const timestamp = get('svix-timestamp');
  const signatureHeader = get('svix-signature');

  if (!id || !timestamp || !signatureHeader) {
    return { ok: false, reason: 'Missing svix-id, svix-timestamp or svix-signature header.' };
  }

  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return { ok: false, reason: 'Invalid svix-timestamp header.' };
  if (Math.abs(nowSeconds - ts) > TOLERANCE_SECONDS) {
    return { ok: false, reason: 'Webhook timestamp is outside the allowed tolerance.' };
  }

  const key = decodeSecret(secret);
  if (!key) return { ok: false, reason: 'Webhook signing secret is malformed.' };

  const expected = createHmac('sha256', key)
    .update(`${id}.${timestamp}.${rawBody}`)
    .digest('base64');

  const candidates = signatureHeader
    .split(' ')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => (part.includes(',') ? part.slice(part.indexOf(',') + 1) : part));

  const matched = candidates.some((candidate) => safeEqual(candidate, expected));
  return matched ? { ok: true } : { ok: false, reason: 'Signature does not match.' };
}

/**
 * Handles a Resend webhook delivery.
 *
 * Verifies the Svix signature before reading anything from the payload, then
 * reports the event. Persisting the event against the CRM activity that sent the
 * email needs a server-side Firestore writer (Firebase Admin credentials); until
 * that is configured the verified event is logged with its email id so it can be
 * correlated, and the endpoint still answers 200 so Resend does not retry.
 */
export function handleResendWebhook(
  rawBody: string,
  headers: Record<string, string | string[] | undefined>,
): ApiResult {
  const secret = process.env.RESEND_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return {
      status: 503,
      body: {
        error: 'RESEND_WEBHOOK_SECRET is not configured, so webhook signatures cannot be verified.',
      },
    };
  }

  const check = verifyResendSignature(rawBody, headers, secret);
  if (!check.ok) {
    const status = check.reason === 'Webhook signing secret is malformed.' ? 503 : 401;
    return { status, body: { error: check.reason ?? 'Invalid webhook signature.' } };
  }

  let event: ResendEvent = {};
  try {
    event = rawBody ? (JSON.parse(rawBody) as ResendEvent) : {};
  } catch {
    return { status: 400, body: { error: 'Webhook body is not valid JSON.' } };
  }

  const emailId = event.data?.email_id ?? null;
  const to = Array.isArray(event.data?.to) ? event.data?.to.join(', ') : (event.data?.to ?? null);
  const recorded = ['email.delivered', 'email.bounced', 'email.complained', 'email.delivery_delayed'].includes(
    event.type ?? '',
  );

  console.log(
    JSON.stringify({
      at: new Date().toISOString(),
      source: 'resend-webhook',
      type: event.type ?? null,
      emailId,
      to,
      recorded,
      bounce: event.data?.bounce?.message ?? null,
    }),
  );

  return {
    status: 200,
    body: { received: true, type: event.type ?? null, emailId, recorded },
  };
}
