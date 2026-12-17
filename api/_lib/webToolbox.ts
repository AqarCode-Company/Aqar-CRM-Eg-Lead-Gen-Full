/**
 * The collection tools, on demand: fetch one page, respect its robots.txt, and read back what it
 * actually says — the readable text, plus the contact fields a page exposes (phone, email, social
 * links, a booking engine).
 *
 * The fetching rules live in webTools.ts and are unchanged: one page at a time, three seconds
 * between two requests to the same host, robots.txt first, and a 403, 429 or captcha stops that
 * host for the rest of the session instead of being retried. This module only adds the request
 * the screen makes, and keeps one session per workspace so the delay between two clicks is real
 * rather than per request.
 */
import type { AuthUser, DbApiResult } from './db.js';
import {
  extractCompanyFields,
  fetchPage,
  newSession,
  type EnrichmentFields,
  type FetchSession,
} from './webTools.js';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** One session per workspace, so the per-host delay survives between two presses of the button. */
const sessions = new Map<string, FetchSession>();

function sessionFor(workspaceId: string): FetchSession {
  const existing = sessions.get(workspaceId);
  if (existing) return existing;
  const created = newSession();
  sessions.set(workspaceId, created);
  return created;
}

/** For tests and for a fresh run after a long pause. */
export function resetWebToolSession(workspaceId: string): void {
  sessions.delete(workspaceId);
}

const FIELD_LABELS: Record<string, string> = {
  phone: 'الهاتف',
  email: 'الإيميل',
  facebook: 'فيسبوك',
  instagram: 'إنستجرام',
  twitter: 'تويتر / X',
  linkedin: 'لينكدإن',
  youtube: 'يوتيوب',
  tiktok: 'تيك توك',
  online_booking: 'حجز أونلاين',
  booking_engine: 'محرك الحجز',
};

export function describeFields(fields: EnrichmentFields): Array<{ key: string; label: string; value: string; quote: string }> {
  return Object.entries(fields)
    .filter(([, field]) => Boolean(field))
    .map(([key, field]) => ({
      key,
      label: FIELD_LABELS[key] ?? key,
      value: field!.value,
      quote: field!.quote,
    }));
}

/**
 * Fetches one page for the screen. The answer always carries what was tried, because a refusal
 * (robots, a captcha, a 429) is information the owner needs rather than an error to swallow.
 */
export async function webToolFetch(user: AuthUser, raw: unknown): Promise<DbApiResult> {
  const body = asRecord(raw);
  const url = text(body.url);
  if (!url) return { status: 400, body: { error: 'Paste an address first.', code: 'URL_REQUIRED' } };
  if (url.length > 2000) return { status: 400, body: { error: 'That address is too long.', code: 'URL_TOO_LONG' } };

  const session = sessionFor(user.uid);
  const result = await fetchPage(url, session);

  if (!result.ok) {
    return {
      status: 200,
      body: {
        ok: false,
        url: result.url,
        reason: result.reason,
        detail: result.detail,
        status_code: result.status ?? null,
      },
    };
  }

  const fields = extractCompanyFields([result]);
  return {
    status: 200,
    body: {
      ok: true,
      url: result.url,
      statusCode: result.status,
      observedAt: result.observedAt,
      characters: result.text.length,
      text: result.text.slice(0, 20_000),
      fields: describeFields(fields),
    },
  };
}
