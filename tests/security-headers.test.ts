import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Header = { key: string; value: string };
type Rule = { source: string; headers: Header[] };

const root = new URL('../', import.meta.url);
const apps = readdirSync(new URL('apps', root));

/** The headers a rule covering every path sets, by lower-cased name. */
function everyPath(rules: Rule[], source: string) {
  const rule = rules.find((entry) => entry.source === source);
  return Object.fromEntries((rule?.headers ?? []).map(({ key, value }) => [key.toLowerCase(), value]));
}

function expectProtected(headers: Record<string, string>) {
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('SAMEORIGIN');
  expect(headers['content-security-policy']).toContain("frame-ancestors 'self'");
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  // Google sign-in opens a popup that must reach its opener, so this one has to stay out.
  expect(headers).not.toHaveProperty('cross-origin-opener-policy');
}

describe('security headers', () => {
  it('covers all seven applications', () => expect(apps).toHaveLength(7));

  it.each(apps)('%s sends them on every path', async (app) => {
    const { default: config } = await import(new URL(`apps/${app}/next.config.ts`, root).pathname);
    expectProtected(everyPath(await config.headers(), '/:path*'));
  });

  it('the legacy client sends them too', () => {
    const config = JSON.parse(readFileSync(new URL('vercel.json', root), 'utf8'));
    expectProtected(everyPath(config.headers, '/(.*)'));
  });
});
