import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { API_PATHS, DAILY_LIMIT, FIVE_MINUTE_LIMIT, HOURLY_LIMIT, PROJECTS, deploymentCapacity, reachedBy, workspaceFolders } from '../scripts/deploy-changed.mjs';

/**
 * Which Vercel projects a change deploys.
 *
 * A project deployed for nothing spends one of the 100 deployments the day allows. A project that is
 * missed keeps serving old code, which is worse, so most of these cases are about not missing one.
 */
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const APPS = readdirSync(path.join(ROOT, 'apps'));
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');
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

describe('Vercel team-wide deployment limits', () => {
  it('uses the daily, hourly, and five-minute windows together', () => {
    expect([DAILY_LIMIT, HOURLY_LIMIT, FIVE_MINUTE_LIMIT]).toEqual([100, 100, 60]);
    expect(deploymentCapacity({ day: 93, hour: 99, fiveMinutes: 58 })).toBe(1);
    expect(deploymentCapacity({ day: 100, hour: 12, fiveMinutes: 1 })).toBe(0);
    expect(deploymentCapacity({ day: 50, hour: 100, fiveMinutes: 0 })).toBe(0);
    expect(deploymentCapacity({ day: 50, hour: 3, fiveMinutes: 60 })).toBe(0);
  });

  it('keeps manual deployments tied to changes on main', () => {
    const workflow = read('.github/workflows/deploy-changed-apps.yml');
    expect(workflow).toContain('Confirm this commit is still main');
    expect(workflow).not.toContain('Deploy one project, changed or not');
    expect(workflow).not.toContain('--app=');
    expect(workflow).not.toContain('--budget=60');
  });

  it('rejects forced-app and custom-budget arguments without contacting Vercel', () => {
    for (const argument of ['--app=crm-sales', '--budget=60']) {
      const result = spawnSync(process.execPath, [path.join(ROOT, 'scripts/deploy-changed.mjs'), argument], {
        cwd: ROOT,
        encoding: 'utf8',
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('Only --dry-run is supported');
    }
  });

  it('disables Vercel Git auto-deployments for all managed projects', () => {
    for (const project of Object.keys(PROJECTS)) {
      const file = project === 'api' ? 'vercel.json' : `apps/${project}/vercel.json`;
      const config = JSON.parse(read(file));
      expect(config.git.deploymentEnabled).toEqual({ '**': false, main: false });
    }
  });
});
