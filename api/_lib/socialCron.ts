/**
 * The timer behind scheduled posts.
 *
 * A scheduled post that only goes out while somebody has the screen open is not scheduled. This
 * route is the same publish path the screen uses, called on a clock, with no user in the request:
 * the secret is the only credential, and it can do exactly one thing — publish what is already
 * approved and due.
 *
 * Vercel sends `Authorization: Bearer $CRON_SECRET` on a cron invocation, so the same check serves
 * both Vercel's own cron and any outside scheduler that is given the URL and the secret.
 */
import { publishDueAcrossWorkspaces } from './socialPublish.js';

export interface CronResult {
  status: number;
  body: unknown;
}

function readSecret(query: Record<string, string | string[] | undefined>, headers: Record<string, string | string[] | undefined>): string {
  const header = headers.authorization;
  const value = Array.isArray(header) ? header[0] : header;
  if (value && value.startsWith('Bearer ')) return value.slice('Bearer '.length).trim();
  const fromQuery = query.secret;
  return (Array.isArray(fromQuery) ? fromQuery[0] : fromQuery) ?? '';
}

export async function handleSocialCron(input: {
  query: Record<string, string | string[] | undefined>;
  headers: Record<string, string | string[] | undefined>;
  limit?: number;
}): Promise<CronResult> {
  const expected = process.env.CRON_SECRET;
  if (!expected) {
    return {
      status: 503,
      body: {
        code: 'no_cron_secret',
        error: 'CRON_SECRET is not set. Nothing runs on a timer until it is, because an open endpoint that publishes is worse than a late post.',
      },
    };
  }
  if (readSecret(input.query, input.headers) !== expected) {
    return { status: 401, body: { code: 'unauthorized', error: 'Wrong or missing secret.' } };
  }
  const result = await publishDueAcrossWorkspaces(input.limit ?? 5);
  return { status: 200, body: { ranAt: new Date().toISOString(), ...result } };
}
