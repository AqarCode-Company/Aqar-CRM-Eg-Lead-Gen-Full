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
 * It also has to read more than one report, because the tenant-boundary suite runs in its own
 * process (it points DATABASE_URL at its own database at import time, so it cannot share a worker
 * with the suites that use the main test database). A gate that only read the main report would
 * either miss that suite or force it back into the shared process.
 *
 * Each case runs the real script against synthetic Vitest reports, so the exit code is the evidence
 * rather than a reading of the source.
 */
const script = 'scripts/assert-db-suites.mjs';

const suite = (name: string, statuses: string[]) => ({
  name: `/repo/${name}`,
  assertionResults: statuses.map((status) => ({ status })),
});

function run(reports: unknown[] | null, missing = false): { status: number | null; stderr: string; stdout: string } {
  const dir = mkdtempSync(join(tmpdir(), 'db-suite-gate-'));
  const paths = (reports ?? []).map((report, index) => {
    const path = join(dir, `vitest-${index}.json`);
    writeFileSync(path, JSON.stringify(report));
    return path;
  });
  if (missing) paths.push(join(dir, 'vitest-postgres.json'));
  const result = spawnSync(process.execPath, [script, ...paths], { encoding: 'utf8' });
  return { status: result.status, stderr: result.stderr ?? '', stdout: result.stdout ?? '' };
}

describe('assert-db-suites gate', () => {
  it('passes when an integration suite executed', () => {
    const result = run([{ testResults: [suite('api/_lib/thing.integration.test.ts', ['passed', 'passed'])] }]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('1 database suites ran across 1 report(s), 2 tests passed');
  });

  it('fails when a postgres suite skipped, not only an integration one', () => {
    const result = run([
      { testResults: [suite('tests/integration/dbTenantBoundary.postgres.test.ts', ['skipped', 'pending'])] },
    ]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('dbTenantBoundary.postgres.test.ts');
  });

  it('reads every report, so a suite that ran in its own process counts', () => {
    const result = run([
      { testResults: [suite('api/_lib/comms.integration.test.ts', ['passed'])] },
      { testResults: [suite('tests/integration/dbTenantBoundary.postgres.test.ts', ['passed', 'passed'])] },
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('2 database suites ran across 2 report(s), 3 tests passed');
  });

  it('judges a suite by the best result it produced, when it appears in both reports', () => {
    // The tenant-boundary file is collected by the main run too, where it skips because only the
    // tenant run has its database variable. It executed in the other report, so the gate passes.
    const result = run([
      {
        testResults: [
          suite('tests/integration/dbTenantBoundary.postgres.test.ts', ['skipped']),
          suite('api/_lib/comms.integration.test.ts', ['passed']),
        ],
      },
      { testResults: [suite('tests/integration/dbTenantBoundary.postgres.test.ts', ['passed', 'passed'])] },
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('2 database suites ran across 2 report(s), 3 tests passed');
  });

  it('fails when the second report is missing rather than ignoring it', () => {
    const result = run([{ testResults: [suite('api/_lib/comms.integration.test.ts', ['passed'])] }], true);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('cannot prove the database suites ran');
  });

  it('fails when a postgres suite executed but an integration suite skipped', () => {
    const result = run([
      { testResults: [suite('tests/integration/apiTokenIntegrity.postgres.test.ts', ['passed'])] },
      { testResults: [suite('api/_lib/comms.integration.test.ts', ['skipped'])] },
    ]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('comms.integration.test.ts');
    expect(result.stderr).not.toContain('apiTokenIntegrity');
  });

  it('fails when no database suite was collected at all', () => {
    const result = run([{ testResults: [suite('src/lib/style.test.ts', ['passed'])] }]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('No database test files were collected');
  });

  it('fails when no report path is given', () => {
    const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('No vitest report path given');
  });
});
