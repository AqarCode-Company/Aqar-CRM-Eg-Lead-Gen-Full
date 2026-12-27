import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_HOSTS } from '../packages/ui/src/shell/apps';
import { SERVED, SHELL_ROUTES } from '../packages/ui/src/shell/nav';

/**
 * The address the first version of the product used still answers: it is the API project's own host,
 * and Meta, bookmarks and sent links hold it. Every screen moves on to the application that owns
 * it, and nothing under /api/ is ever redirected, because the webhooks and the crons live there.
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

/** Screens that were built after the first version, so no old link to them exists. */
const NEVER_ON_THE_OLD_ADDRESS = ['/evidence', '/research', '/opportunity-discovery', '/proposals', '/briefs', '/solutions', '/projects', '/workflows'];

describe('the old address', () => {
  it.each(SHELL_ROUTES.flatMap((group) => group.items).filter((route) => !NEVER_ON_THE_OLD_ADDRESS.includes(route.path)))(
    'sends $path to its application',
    ({ path, owner }) => expect(follow(path)).toBe(`${APP_HOSTS[owner]}${path}`),
  );

  it('keeps the record in a link to one company, competitor or price list', () => {
    expect(follow('/companies/c-1')).toBe(`${APP_HOSTS['crm-sales']}/companies/c-1`);
    expect(follow('/competitors/k-1')).toBe(`${APP_HOSTS['market-research']}/competitors/k-1`);
    expect(follow('/websites/pricing')).toBe(`${APP_HOSTS['commercial-hub']}/websites/pricing`);
  });

  it.each(['/privacy-policy', '/terms', '/data-deletion', '/data-deletion/confirmed'])('sends the public page %s to crm-sales', (path) => {
    expect(follow(path)).toBe(`${APP_HOSTS['crm-sales']}${path}`);
  });

  it.each(['/api/health', '/api/db/companies-page', '/api/webhooks/meta', '/api/social/oauth', '/api/cron/social'])('never redirects %s', (path) => {
    expect(follow(path)).toBeNull();
  });

  it('names only hosts and screens that exist', () => {
    for (const { source, destination } of redirects) {
      const [app] = Object.entries(APP_HOSTS).find(([, host]) => destination === `${host}/$1`) ?? [];
      expect(app, destination).toBeDefined();
      for (const name of /^\/\(\(\?:([a-z|-]+)\)/.exec(source)?.[1]?.split('|') ?? []) {
        expect(SERVED[app as keyof typeof SERVED]).toContain(`/${name}`);
      }
    }
  });
});
