/**
 * Negative control for `pnpm run lint:workspace`.
 *
 * A green lint proves only that Oxlint started. The type-aware rules run in a second binary,
 * `oxlint-tsgolint`; if it stops loading, or `typeAware` is switched off, a floating promise goes
 * unreported and the command still exits 0. So a file with a known violation has to fail under the
 * repository's own configuration, and the corrected file has to pass.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const oxlint = join(root, 'node_modules', 'oxlint', 'bin', 'oxlint');

function lint(source) {
  const dir = mkdtempSync(join(tmpdir(), 'aqar-lint-'));
  try {
    writeFileSync(
      join(dir, 'tsconfig.json'),
      JSON.stringify({ compilerOptions: { strict: true, target: 'ES2022', module: 'ESNext' }, include: ['*.ts'] }),
    );
    writeFileSync(join(dir, 'sample.ts'), source);
    const run = spawnSync(
      process.execPath,
      [oxlint, dir, '--config', join(root, '.oxlintrc.json'), '--deny-warnings'],
      { cwd: root, encoding: 'utf8' },
    );
    return { status: run.status, output: `${run.stdout}${run.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const SAVE = 'export async function save(): Promise<void> {}\n';

test('an unawaited promise fails the workspace lint', () => {
  const { status, output } = lint(`${SAVE}export function run(): void {\n  save();\n}\n`);
  assert.notEqual(status, 0, output);
  assert.match(output, /no-floating-promises/);
});

test('the same file passes once the promise is awaited', () => {
  const { status, output } = lint(`${SAVE}export async function run(): Promise<void> {\n  await save();\n}\n`);
  assert.equal(status, 0, output);
});
