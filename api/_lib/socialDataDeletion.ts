/**
 * Meta's data deletion callback, in two pieces that can be tested without a database.
 *
 * Meta posts a `signed_request`: the payload, a dot, and an HMAC-SHA256 of the payload under the
 * app secret. Nothing inside it is trusted until that signature matches, because the body arrives
 * from the open internet with no user and no session.
 *
 * The response Meta expects is a URL the person can visit and a code they can quote, so the code is
 * generated here and stored with the request; the URL points at the confirmation page in the app.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export interface SignedRequestPayload {
  algorithm?: string;
  expires?: number;
  issued_at?: number;
  user_id?: string;
  oauth_token?: string;
}

/** Meta's signed_request, verified. Returns null when the signature or the shape is wrong. */
export function readSignedRequest(signed: string, appSecret: string): SignedRequestPayload | null {
  if (!signed || !appSecret) return null;
  const [encodedSignature, encodedPayload] = signed.split('.');
  if (!encodedSignature || !encodedPayload) return null;
  const expected = createHmac('sha256', appSecret).update(encodedPayload).digest();
  let given: Buffer;
  try {
    given = Buffer.from(encodedSignature.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  } catch {
    return null;
  }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let payload: SignedRequestPayload;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')) as SignedRequestPayload;
  } catch {
    return null;
  }
  if (!payload || typeof payload !== 'object') return null;
  if (payload.expires && payload.expires * 1000 < Date.now()) return null;
  return payload;
}

/** The code the person quotes, and the page that shows it back to them. */
export function confirmationFor(appUrl: string, code: string): { url: string; confirmation_code: string } {
  const base = appUrl.replace(/\/+$/, '');
  return { url: `${base}/data-deletion/confirmed?code=${encodeURIComponent(code)}`, confirmation_code: code };
}

export function newConfirmationCode(): string {
  return randomBytes(8).toString('hex').toUpperCase();
}

/** The `signed_request` out of either body shape Meta has used: a form post or a JSON body. */
export function signedRequestFromBody(raw: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { signed_request?: unknown };
      return typeof parsed.signed_request === 'string' ? parsed.signed_request : '';
    } catch {
      return '';
    }
  }
  try {
    return new URLSearchParams(trimmed).get('signed_request') ?? '';
  } catch {
    return '';
  }
}
