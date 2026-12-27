import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { AppSlug } from '../packages/ui/src/shell/apps';
import { SERVED, SHELL_ROUTES, SIDEBAR_APP_ORDER, routeHost } from '../packages/ui/src/shell/nav';

/**
 * The route table and the route files, held together.
 *
 * `SERVED` decides where a sidebar item points and the `app/` directories decide what answers, and
 * nothing made the two agree: `/social` had a page and no `SERVED` entry, so its item sent people
 * to the retired host, and a gate redirected to a `/login` its application does not have. Both
 * type-check, and both only show up when someone clicks.
 */

const ROOT = process.cwd();

function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === 'node_modules' || entry.name === '.next') return [];
    const full = join(dir, entry.name);
    return entry.isDirectory() ? files(full) : [full];
  });
}

/** The URL a page file answers: route groups drop out, and `app/page.tsx` is `/`. */
function pageRoute(appDir: string, file: string): string {
  const parts = file.slice(appDir.length + 1).split(/[\\/]/).slice(0, -1).filter((part) => !/^\(.*\)$/.test(part));
  return `/${parts.join('/')}`;
}

function routes(app: AppSlug, group = ''): string[] {
  const appDir = join(ROOT, 'apps', app, 'app');
  return files(join(appDir, group)).filter((file) => /[\\/]page\.tsx$/.test(file)).map((file) => pageRoute(appDir, file));
}

/** Every literal `redirect('/x')` or `router.replace('/x')` target the source names. */
function redirectTargets(source: string): string[] {
  return [...source.matchAll(/\b(?:redirect|router\.(?:replace|push))\(\s*'(\/[^'?#]*)/g)].map((match) => match[1] ?? '');
}

describe('the route table against the route files', () => {
  it.each(SIDEBAR_APP_ORDER)('%s serves exactly the static screens it has', (app) => {
    const all = routes(app);
    expect(all.length, `${app} has no pages to check`).toBeGreaterThan(0);

    const missingFromTable = routes(app, '(app)').filter((route) => !route.includes('[') && !SERVED[app].includes(route));
    expect(missingFromTable, 'a screen the navigation would send to the retired host').toEqual([]);
    expect(SERVED[app].filter((route) => !all.includes(route)), 'a listed route with no page').toEqual([]);
  });

  it('sends no sidebar item to the retired legacy host', () => {
    const items = SHELL_ROUTES.flatMap((group) => group.items);
    expect(items.length).toBeGreaterThan(0);
    expect(items.filter((route) => routeHost(route) === 'legacy').map((route) => route.id)).toEqual([]);
  });

  it.each(SIDEBAR_APP_ORDER)('%s redirects only to routes it has', (app) => {
    const known = new Set(routes(app));
    const dead = [...files(join(ROOT, 'apps', app, 'app')), ...files(join(ROOT, 'apps', app, 'features'))]
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .flatMap((file) => redirectTargets(readFileSync(file, 'utf8')).filter((target) => !known.has(target)).map((target) => `${file.slice(ROOT.length + 1)} -> ${target}`));
    expect(dead).toEqual([]);
  });

  it('reads the redirect forms the gates use', () => {
    expect(redirectTargets("if (x) redirect('/login'); router.replace('/jobs')")).toEqual(['/login', '/jobs']);
  });
});
