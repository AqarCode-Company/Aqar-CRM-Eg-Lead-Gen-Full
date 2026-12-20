import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * Every per-workspace rate-limit call writes a row in `crm.api_rate_limits`, and migration 0031
 * gave that row a foreign key to `crm.workspaces`. A call made before the tenant row exists fails
 * with `23503`, and every caller here turns a limiter failure into a 503, so the user would see an
 * outage where the request should simply have run.
 *
 * The email and Sheets handlers already provision the tenant first; the `/api/db/*` limiter added
 * with the expensive-action limits did not, and nothing failed loudly enough to notice. This test
 * is the thing that notices: each limiter call has to sit after `ensureWorkspaceFor` in the same
 * function, in both files that call it.
 */
const SOURCES = ['api/_lib/db.ts', 'api/_lib/apiHandlers.ts'];
const LOOKBACK = 800;

/** Call sites only: the declaration of `consumeApiRateLimit` also matches the name. */
function limiterCalls(source: string): number[] {
  return [...source.matchAll(/consumeApiRateLimit\(/g)]
    .map((match) => match.index ?? 0)
    .filter((at) => !source.slice(Math.max(0, at - 40), at).includes('function '));
}

describe('rate limiting runs after tenant provisioning', () => {
  for (const path of SOURCES) {
    it(`${path} provisions the tenant before every limit call`, () => {
      const source = readFileSync(path, 'utf8');
      const calls = limiterCalls(source);
      expect(calls.length, 'no limiter call found; the guard would pass vacuously').toBeGreaterThan(0);

      for (const at of calls) {
        const window = source.slice(Math.max(0, at - LOOKBACK), at);
        const line = source.slice(0, at).split('\n').length;
        expect(
          window.includes('ensureWorkspaceFor('),
          `${path}:${line} calls consumeApiRateLimit without ensureWorkspaceFor ahead of it; the rate-limit row references crm.workspaces (migration 0031)`,
        ).toBe(true);
      }
    });
  }

  it('still finds the limiter in both files, so the guard cannot go quiet', () => {
    const total = SOURCES.reduce((sum, path) => sum + limiterCalls(readFileSync(path, 'utf8')).length, 0);
    expect(total).toBeGreaterThanOrEqual(3);
  });
});
