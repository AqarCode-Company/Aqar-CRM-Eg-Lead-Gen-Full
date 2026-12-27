import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { API_PATHS, PROJECTS, reachedBy, roomAt, workspaceFolders } from '../scripts/deploy-changed.mjs';

/**
 * Which Vercel projects a change deploys.
 *
 * A project deployed for nothing spends one of the 100 deployments the day allows. A project that is
 * missed keeps serving old code, which is worse, so most of these cases are about not missing one.
 */
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const APPS = readdirSync(path.join(ROOT, 'apps'));
const reached = (...files: string[]) => Object.keys(PROJECTS).filter((project) => reachedBy(ROOT, project, files));

describe('the projects a change deploys', () => {
  it('knows every application, and the API', () => {
    expect(Object.keys(PROJECTS).sort()).toEqual(['api', ...APPS].sort());
  });

  it('deploys one application for a change inside it', () => {
    expect(reached('apps/crm-sales/features/crm/validation.ts')).toEqual(['crm-sales']);
  });

  it('deploys every application for a change to the shared interface, and not the API', () => {
    expect(reached('packages/ui/src/shell/nav.ts').sort()).toEqual([...APPS].sort());
  });

  it('follows a dependency of a dependency', () => {
    // venture-studio does not name contracts itself: it comes with api-client.
    expect(workspaceFolders(ROOT, 'venture-studio')).toContain('packages/contracts/');
  });

  it('deploys everything when the installed packages change', () => {
    expect(reached('pnpm-lock.yaml')).toEqual(Object.keys(PROJECTS));
  });

  it('deploys the API alone for a change to its functions', () => {
    expect(reached('api/_lib/db.ts')).toEqual(['api']);
  });

  it('deploys nothing for documents, tests, migrations and pipelines', () => {
    expect(
      reached(
        'docs/README.md',
        'README.md',
        'e2e/next/lib/crm-sales.mjs',
        'tests/deploy-changed.test.ts',
        'db/migrations/0000_base_schema.sql',
        '.github/workflows/ci.yml',
        '.agents/skills/devops-vercel/SKILL.md',
        'apps/crm-sales/features/crm/validation.test.ts',
        'api/_lib/apiHandlers.test.ts',
      ),
    ).toEqual([]);
  });

  it('still deploys when a built file changes beside a test', () => {
    expect(reached('apps/crm-sales/a.test.ts', 'apps/crm-sales/a.ts')).toEqual(['crm-sales']);
  });

  it('covers everything the API imports from outside its folder', () => {
    const outside = new Set<string>();
    for (const entry of readdirSync(path.join(ROOT, 'api'), { recursive: true, encoding: 'utf8' })) {
      if (!entry.endsWith('.ts') || entry.endsWith('.test.ts')) continue;
      const file = path.join(ROOT, 'api', entry);
      for (const [, specifier] of readFileSync(file, 'utf8').matchAll(/(?:from|import\()\s*['"]([^'"]+)['"]/g)) {
        if (specifier?.startsWith('@aqar/')) outside.add(`packages/${specifier.split('/')[1]}/`);
        if (specifier?.startsWith('.')) {
          const target = path.relative(ROOT, path.resolve(path.dirname(file), specifier)).split(path.sep).join('/');
          if (!target.startsWith('api/')) outside.add(target);
        }
      }
    }
    expect(outside.size).toBeGreaterThan(0);
    expect([...outside].filter((target) => !API_PATHS.some((entry) => target.startsWith(entry)))).toEqual([]);
  });
});

describe('when the daily limit has room again', () => {
  const DAY = 86_400_000;

  it('is when the oldest deployments in the way are a day old', () => {
    expect(roomAt([300, 100, 200], 2, 3)?.getTime()).toBe(200 + DAY);
  });

  it('is now when the run fits, and never when the budget is smaller than the run', () => {
    expect(roomAt([100], 2, 3)?.getTime()).toBeGreaterThan(Date.now() - 1000);
    expect(roomAt([100], 5, 3)).toBeNull();
  });
});
