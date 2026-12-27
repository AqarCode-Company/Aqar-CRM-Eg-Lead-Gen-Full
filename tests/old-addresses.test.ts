import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PRODUCT_ORIGIN } from '../packages/ui/src/shell/apps';
import { SHELL_ROUTES } from '../packages/ui/src/shell/nav';

/**
 * The address the first version of the product used still answers: it is the API project's own host,
 * and Meta, bookmarks and sent links hold it. Every screen moves on to the product's one address, and nothing under /api/ is ever redirected, because the webhooks and the crons live there.
 */
type Redirect = { source: string; destination: string };
const { redirects } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as { redirects: Redirect[] };

/** Every source is one regular expression with one group, and the first match wins, as on Vercel. */
function follow(path: string): string | null {
  for (const { source, destination } of redirects) {
    const match = new RegExp(`^${source}$`).exec(path);
    if (match) return destination.replace('$1', match[1] ?? '');
  }
  return null;
}

describe('the old address', () => {
  it.each(SHELL_ROUTES.flatMap((group) => group.items))(
    'sends $path to the one address',
    ({ path }) => expect(follow(path)).toBe(`${PRODUCT_ORIGIN}${path}`),
  );

  it('keeps the record in a link to one company, competitor or price list', () => {
    expect(follow('/companies/c-1')).toBe(`${PRODUCT_ORIGIN}/companies/c-1`);
    expect(follow('/competitors/k-1')).toBe(`${PRODUCT_ORIGIN}/competitors/k-1`);
    expect(follow('/websites/pricing')).toBe(`${PRODUCT_ORIGIN}/websites/pricing`);
  });

  it.each(['/privacy-policy', '/terms', '/data-deletion', '/data-deletion/confirmed'])('sends the public page %s to crm-sales', (path) => {
    expect(follow(path)).toBe(`${PRODUCT_ORIGIN}${path}`);
  });

  it.each(['/api/health', '/api/db/companies-page', '/api/webhooks/meta', '/api/social/oauth', '/api/cron/social'])('never redirects %s', (path) => {
    expect(follow(path)).toBeNull();
  });
});
