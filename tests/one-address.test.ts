import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { API_HOST, ZONES, zoneRewrites } from '../apps/crm-sales/zones';
import { APP_HOME, APP_HOSTS, PRODUCT_ORIGIN, assetPrefixFor, oneAddressScript, type AppSlug } from '../packages/ui/src/shell/apps';
import { SERVED } from '../packages/ui/src/shell/nav';

/**
 * One address for seven applications, so one sign-in opens them all. CRM & Sales passes a path on by
 * its first segment, which only works while every segment belongs to one application and every
 * screen's segment is listed.
 */
const zones = Object.keys(ZONES) as Array<keyof typeof ZONES>;
/** Every host has these for itself; on the product's address CRM & Sales answers them. */
const ANSWERED_BY_CRM = ['', 'login', 'reset-password'];

/** The first path segment of every page file, with route groups dropped. */
function pageSegments(app: AppSlug): string[] {
  const root = join(process.cwd(), 'apps', app, 'app');
  const walk = (dir: string, parts: string[]): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      if (entry.isDirectory()) return walk(join(dir, entry.name), /^\(.*\)$/.test(entry.name) ? parts : [...parts, entry.name]);
      return entry.name === 'page.tsx' ? [parts[0] ?? ''] : [];
    });
  return existsSync(root) ? [...new Set(walk(root, []))] : [];
}

describe('the one address', () => {
  it.each(zones)('passes on every screen %s has, and nothing it has not', (app) => {
    const segments = pageSegments(app).filter((segment) => !ANSWERED_BY_CRM.includes(segment));
    expect([...ZONES[app]].sort()).toEqual(segments.sort());
  });

  it('gives every path to one application only', () => {
    const all = [...Object.values(ZONES).flat(), ...pageSegments('crm-sales')];
    expect(all.filter((segment, index) => all.indexOf(segment) !== index)).toEqual([]);
  });

  it.each(Object.entries(APP_HOME))('%s has its home at %s', (app, path) => {
    expect(SERVED[app as AppSlug]).toContain(path);
  });

  it('sends screens and scripts to the deployed hosts, and /api to the API', () => {
    const rewrites = zoneRewrites({ production: true });
    expect(rewrites).toContainEqual({ source: '/competitors', destination: `${APP_HOSTS['market-research']}/competitors` });
    expect(rewrites).toContainEqual({ source: '/competitors/:path+', destination: `${APP_HOSTS['market-research']}/competitors/:path+` });
    // A bare screen path is never passed on with a trailing slash: the app's 308 back to it would loop.
    const screens = rewrites.filter((rule) => rule.source !== '/api/:path*' && !rule.source.includes('/_next/'));
    expect(screens.some((rule) => rule.source.endsWith(':path*'))).toBe(false);
    expect(rewrites).toContainEqual({
      source: '/zones/venture-studio/_next/:path*',
      destination: `${APP_HOSTS['venture-studio']}/zones/venture-studio/_next/:path*`,
    });
    expect(rewrites).toContainEqual({ source: '/api/:path*', destination: `${API_HOST}/api/:path*` });
  });

  it.each(zones)('%s serves its scripts under its own prefix', async (app) => {
    const { default: config } = await import(join(process.cwd(), 'apps', app, 'next.config.ts'));
    expect(config.assetPrefix).toBe(`/zones/${app}`);
    expect(assetPrefixFor(app)).toBe(config.assetPrefix);
  });

  it('moves a page opened on an application host to the same path, once', () => {
    const run = (hostname: string) => {
      const replace = vi.fn();
      new Function('location', oneAddressScript('market-research'))({ hostname, pathname: '/competitors/k-1', search: '?a=1', hash: '#b', replace });
      return replace;
    };
    expect(run(new URL(APP_HOSTS['market-research']).hostname)).toHaveBeenCalledWith(`${PRODUCT_ORIGIN}/competitors/k-1?a=1#b`);
    expect(run(new URL(PRODUCT_ORIGIN).hostname)).not.toHaveBeenCalled();
    expect(run('127.0.0.1')).not.toHaveBeenCalled();
    expect(oneAddressScript('crm-sales')).toBe('');
  });

  it("opens the application's own first screen from its bare host, not CRM & Sales's", () => {
    const run = (hostname: string) => {
      const replace = vi.fn();
      new Function('location', oneAddressScript('solution-studio'))({ hostname, pathname: '/', search: '', hash: '', replace });
      return replace;
    };
    expect(run(new URL(APP_HOSTS['solution-studio']).hostname)).toHaveBeenCalledWith(`${PRODUCT_ORIGIN}${APP_HOME['solution-studio']}`);
  });
});

describe('the README lists the live addresses', () => {
  it('names every application with its one-address home and its own host', () => {
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    for (const [app, host] of Object.entries(APP_HOSTS)) {
      const home = APP_HOME[app as AppSlug];
      const row = readme.split('\n').find((line) => line.startsWith(`| \`${app}\` |`));
      expect(row, app).toBeDefined();
      expect(row).toContain(`| ${PRODUCT_ORIGIN}${home} |`);
      expect(row).toContain(`| ${host} |`);
    }
    expect(readme).toContain(`| ${API_HOST} |`);
  });
});
