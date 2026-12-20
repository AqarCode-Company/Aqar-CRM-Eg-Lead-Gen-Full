/**
 * The CRM's server-side API, written once and used by both hosts.
 *
 * The Express server (server.ts, used by `npm run dev` and any node host) and the
 * Vercel functions under api/ both call these handlers, so there is a single
 * implementation of the Google Sheets proxy and the email relay. Each handler takes
 * the parsed request body and returns a status plus a JSON body; it never touches a
 * request or response object, which is what lets both hosts share it.
 */

import { authenticateRequest, consumeApiRateLimit, ensureWorkspaceFor } from './db.js';

export interface ApiResult {
  status: number;
  body: unknown;
}

export const HEALTH_BODY = { status: 'ok', service: 'aqarcode-crm' };

export function parseGoogleSheetsUrl(
  rawUrl: string,
): { spreadsheetId: string; gid: string } | null {
  if (!rawUrl) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.hostname !== 'docs.google.com') return null;
  const match = parsed.pathname.match(/^\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!match) return null;
  // The gid becomes part of the export address, so only digits may pass through.
  const rawGid = parsed.searchParams.get('gid') ?? '0';
  const gid = /^\d{1,12}$/.test(rawGid) ? rawGid : '0';
  return { spreadsheetId: match[1], gid };
}

/**
 * Linear-time address check. The old /^[^\s@]+@[^\s@]+\.[^\s@]+$/ backtracked polynomially on a long
 * run of dots after the '@', so a crafted recipient could stall the handler that validated it.
 */
export function isEmailAddress(value: string): boolean {
  if (!value || value.length > 254) return false;
  if (/\s/.test(value)) return false;
  const at = value.indexOf('@');
  if (at <= 0 || at !== value.lastIndexOf('@')) return false;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  if (!local || local.length > 64) return false;
  if (!domain || domain.length > 253) return false;
  if (domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) return false;
  return domain.lastIndexOf('.') > 0;
}

/** Safe public Google Sheets CSV proxy: avoids browser CORS and blocks SSRF. */
export async function handleSheetsFetch(
  rawBody: unknown,
  headers: Record<string, string | string[] | undefined>,
): Promise<ApiResult> {
  const auth = await authenticateRequest(headers, { requireVerifiedEmail: true });
  if ('status' in auth) return auth;
  try {
    const body = (rawBody ?? {}) as { url?: unknown };
    const rawUrl = typeof body.url === 'string' ? body.url : '';
    const parsed = parseGoogleSheetsUrl(rawUrl);
    if (!parsed) {
      return {
        status: 400,
        body: {
          error: 'Invalid Google Sheets URL. Expected https://docs.google.com/spreadsheets/d/...',
        },
      };
    }

    let allowed: boolean;
    try {
      // The rate-limit table references the tenant row, so it must exist before the first limit call.
      await ensureWorkspaceFor(auth);
      allowed = await consumeApiRateLimit(auth.uid, 'sheets-fetch', 30, 600);
    } catch (err) {
      console.error('Google Sheets rate-limit store unavailable.', err instanceof Error ? err.name : 'unknown');
      return { status: 503, body: { error: 'Spreadsheet service is temporarily unavailable. Please try again later.' } };
    }
    if (!allowed) {
      return { status: 429, body: { error: 'Too many spreadsheet requests. Please try again later.', retryAfterSeconds: 600 } };
    }

    // The host is fixed here, and the sheet id and gid are already restricted to
    // [a-zA-Z0-9-_] and digits, so no part of this address can be steered elsewhere.
    const exportUrl = new URL('https://docs.google.com');
    exportUrl.pathname = `/spreadsheets/d/${parsed.spreadsheetId}/export`;
    exportUrl.searchParams.set('format', 'csv');
    exportUrl.searchParams.set('gid', parsed.gid);
    const response = await fetch(exportUrl.toString(), {
      headers: { 'User-Agent': 'AqarCode-CRM/1.0' },
      redirect: 'follow',
    });

    if (!response.ok) {
      return {
        status: 422,
        body: {
          error: `Could not read public Google Sheet (HTTP ${response.status}). Make sure sharing is set to "Anyone with the link can view".`,
        },
      };
    }

    const contentType = response.headers.get('content-type') || '';
    const text = await response.text();
    if (contentType.includes('text/html') || text.trim().startsWith('<!DOCTYPE html')) {
      return {
        status: 422,
        body: {
          error:
            'The Google Sheet appears private or requires sign-in. Set sharing to "Anyone with the link" as Viewer.',
        },
      };
    }

    return {
      status: 200,
      body: { title: `GoogleSheet_${parsed.spreadsheetId.slice(0, 8)}`, csv: text },
    };
  } catch (err) {
    console.error('Google Sheets proxy failed.', err instanceof Error ? err.name : 'unknown');
    return { status: 502, body: { error: 'Unable to retrieve the Google Sheet. Please try again later.' } };
  }
}

/** Direct CRM email delivery via Resend when configured, or explicit client handoff. */
export async function handleEmailSend(
  rawBody: unknown,
  headers: Record<string, string | string[] | undefined>,
): Promise<ApiResult> {
  const auth = await authenticateRequest(headers, { requireVerifiedEmail: true });
  if ('status' in auth) return auth;

  // Email is an outbound side effect. Bound the complete payload (not only the
  // body field) before parsing/forwarding it to the provider.
  let payloadBytes: number;
  try {
    payloadBytes = Buffer.byteLength(JSON.stringify(rawBody ?? {}), 'utf8');
  } catch {
    return { status: 400, body: { error: 'Invalid email request payload.' } };
  }
  if (payloadBytes > 16 * 1024) {
    return { status: 413, body: { error: 'Email request payload is too large.' } };
  }

  let allowed: boolean;
  try {
    // The rate-limit table references the tenant row, so it must exist before the first limit call.
    await ensureWorkspaceFor(auth);
    allowed = await consumeApiRateLimit(auth.uid, 'email-send', 10, 600);
  } catch (err) {
    console.error('Email rate-limit store unavailable.', err instanceof Error ? err.name : 'unknown');
    return { status: 503, body: { error: 'Email service is temporarily unavailable. Please try again later.' } };
  }
  if (!allowed) {
    return { status: 429, body: { error: 'Too many email requests. Please try again later.', retryAfterSeconds: 600 } };
  }

  try {
    const body = (rawBody ?? {}) as {
      to?: unknown;
      subject?: unknown;
      body?: unknown;
      replyTo?: unknown;
    };
    const to = typeof body.to === 'string' ? body.to.trim() : '';
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
    const text = typeof body.body === 'string' ? body.body.trim() : '';
    const replyTo = typeof body.replyTo === 'string' ? body.replyTo.trim() : '';

    if (!isEmailAddress(to)) {
      return { status: 400, body: { error: 'A valid recipient email address is required.' } };
    }
    if (!subject || subject.length > 250) {
      return { status: 400, body: { error: 'Email subject is required (max 250 characters).' } };
    }
    if (!text || text.length > 10000) {
      return { status: 400, body: { error: 'Email body is required (max 10000 characters).' } };
    }
    if (replyTo && !isEmailAddress(replyTo)) {
      return { status: 400, body: { error: 'Invalid reply-to email address.' } };
    }

    const apiKey = process.env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      return {
        status: 200,
        body: {
          sent: false,
          mode: 'client_handoff',
          message:
            'Server email relay (RESEND_API_KEY) is not configured. Using mailto client handoff + CRM activity logging.',
        },
      };
    }

    const fromAddress = process.env.EMAIL_FROM?.trim() || 'AqarCode CRM <onboarding@resend.dev>';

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
        text,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });

    const resendPayload = (await resendResp.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
    };

    if (!resendResp.ok) {
      // Provider messages may contain account, policy, or infrastructure details.
      // Keep those details in server-side diagnostics only; return a stable error.
      console.error('Email provider rejected delivery.', {
        status: resendResp.status,
        providerMessagePresent: Boolean(resendPayload.message),
      });
      return {
        status: 502,
        body: { error: 'Email delivery could not be completed. Please try again later.' },
      };
    }

    return { status: 200, body: { sent: true, mode: 'resend', id: resendPayload.id ?? null } };
  } catch (err) {
    console.error('Email delivery failed.', err instanceof Error ? err.name : 'unknown');
    return { status: 502, body: { error: 'Email delivery failed. Please try again later.' } };
  }
}
