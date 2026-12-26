import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/**
 * `scripts/check-db-counts.mjs` is what keeps the chain's size honest. The size is stated in nine
 * places, and the last drift was an off-by-one (35 up files where the chain had 36) that looked
 * plausible enough to survive review.
 *
 * Each case runs the real script against a copy of the real documents, so the exit code is the
 * evidence rather than a reading of the source. The interesting case is the second one: a guard
 * that only passes would be indistinguishable from a guard that checks nothing.
 */
const script = 'scripts/check-db-counts.mjs';

/**
 * The script names the documents it checks, and the fixture copies exactly those. Importing the
 * module would need a type declaration for a `.mjs` file and put the path above the repository
 * root; asking the script instead keeps one source of truth and stays plain JavaScript.
 */
function documents(): string[] {
  const result = spawnSync(process.execPath, [script, '--list-claims'], { encoding: 'utf8' });
  expect(result.status).toBe(0);
  return JSON.parse(result.stdout) as string[];
}

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'db-counts-'));
  cpSync('db/migrations', join(root, 'db/migrations'), { recursive: true });
  return root;
}

function withDocuments(root: string) {
  for (const file of documents()) {
    const target = join(root, file);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(file, target);
  }
}

function run(root: string) {
  return spawnSync(process.execPath, [script, '--root', root], { encoding: 'utf8' });
}

describe('the migration-count guard', () => {
  // Each case spawns the real script (and the fixture ones copy the whole db/migrations tree and
  // spawn several times). A cold Node spawn on a loaded machine exceeds the default 5s, so every
  // subprocess case carries an explicit budget.
  it('passes on the repository as it stands', () => {
    const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/up, \d+ down, \d{4}-\d{4}, \d+ tables/);
  }, 60_000);

  it('fails when a document states the wrong range', () => {
    const root = fixture();
    withDocuments(root);
    const readme = join(root, 'README.md');
    const before = readFileSync(readme, 'utf8');
    const after = before.replace(/SQL migrations \(\d{4}[–-]\d{4}\)/, 'SQL migrations (0000–0099)');
    expect(after).not.toBe(before);
    writeFileSync(readme, after);

    const result = run(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/README\.md:\d+: says last 0099, the tree has \d{4}/);
    rmSync(root, { recursive: true, force: true });
  }, 60_000);

  it('fails when a document stops matching its pattern', () => {
    const root = fixture();
    withDocuments(root);
    const overview = join(root, 'docs/database/overview.md');
    writeFileSync(overview, '# Overview\n\nThe repository uses migrations.\n');

    const result = run(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/docs\/database\/overview\.md: no statement matched/);
    rmSync(root, { recursive: true, force: true });
  }, 60_000);

  it('fails when an up migration has no down file', () => {
    const root = fixture();
    withDocuments(root);
    rmSync(join(root, 'db/migrations', '0036_workflow_foundation.down.sql'));

    const result = run(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/0036_workflow_foundation\.sql: no paired \.down\.sql/);
    rmSync(root, { recursive: true, force: true });
  }, 60_000);

  it('fails when the chain skips a number', () => {
    const root = fixture();
    withDocuments(root);
    // 0035 is the tenant-boundary migration; removing it leaves 0036 in place and a hole at 0035,
    // which is the shape a branch-held number leaves behind if it is lost rather than merged.
    rmSync(join(root, 'db/migrations', '0035_validate_api_rate_limit_workspace_fk.sql'));
    rmSync(join(root, 'db/migrations', '0035_validate_api_rate_limit_workspace_fk.down.sql'));

    const result = run(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/no migration 0035; the chain must run from 0000 without a gap/);
    rmSync(root, { recursive: true, force: true });
  }, 60_000);
});
