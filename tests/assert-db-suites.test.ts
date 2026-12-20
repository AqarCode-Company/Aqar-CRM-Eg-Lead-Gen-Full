import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * `scripts/assert-db-suites.mjs` is the only thing standing between "the database suites skipped"
 * and a green run. It has to cover every convention those suites are named with, or a suite can
 * skip silently just by choosing the other suffix: the tenant-boundary and integrity suites are
 * `*.postgres.test.ts`, while the handler suites are `*.integration.test.ts`.
 *
 * Each case here runs the real script against a synthetic Vitest report, so the exit code is the
 * evidence rather than a reading of the source.
 */
const script = 'scripts/assert-db-suites.mjs';

function run(report: unknown): { status: number | null; stderr: string; stdout: string } {
  const dir = mkdtempSync(join(tmpdir(), 'db-suite-gate-'));
  const path = join(dir, 'vitest.json');
  writeFileSync(path, JSON.stringify(report));
  const result = spawnSync(process.execPath, [script, path], { encoding: 'utf8' });
  return { status: result.status, stderr: result.stderr ?? '', stdout: result.stdout ?? '' };
}

const suite = (name: string, statuses: string[]) => ({
  name: `/repo/${name}`,
  assertionResults: statuses.map((status) => ({ status })),
});

describe('assert-db-suites gate', () => {
  it('passes when an integration suite executed', () => {
    const result = run({ testResults: [suite('api/_lib/thing.integration.test.ts', ['passed', 'passed'])] });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('1 database suites ran, 2 tests passed');
  });

  it('fails when a postgres suite skipped, not only an integration one', () => {
    const result = run({
      testResults: [suite('tests/integration/dbTenantBoundary.postgres.test.ts', ['skipped', 'pending'])],
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('dbTenantBoundary.postgres.test.ts');
  });

  it('fails when a postgres suite executed but an integration suite skipped', () => {
    const result = run({
      testResults: [
        suite('tests/integration/apiTokenIntegrity.postgres.test.ts', ['passed']),
        suite('api/_lib/comms.integration.test.ts', ['skipped']),
      ],
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('comms.integration.test.ts');
    expect(result.stderr).not.toContain('apiTokenIntegrity');
  });

  it('fails when no database suite was collected at all', () => {
    const result = run({ testResults: [suite('src/lib/style.test.ts', ['passed'])] });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('No database test files were collected');
  });

  it('fails when the report is missing rather than assuming a pass', () => {
    const result = spawnSync(process.execPath, [script, '/nonexistent/vitest.json'], { encoding: 'utf8' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('cannot prove the database suites ran');
  });
});
