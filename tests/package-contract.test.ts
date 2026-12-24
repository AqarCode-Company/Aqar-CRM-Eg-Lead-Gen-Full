import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkPackages } from '../scripts/check-package-contract.mjs';

/**
 * The guard behind `docs/engineering/versioning.md`.
 *
 * Two jobs: prove it refuses a package that breaks the policy, and prove it is looking at something
 * in this repository rather than passing on an empty directory.
 */

function fixture(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'aqar-package-contract-'));
  for (const [path, content] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}

const goodManifest = JSON.stringify({
  name: '@aqar/thing',
  version: '0.0.0',
  private: true,
  exports: { '.': './src/index.ts' },
});

describe('the package contract guard', () => {
  it('fails when its scope matches no packages', () => {
    const result = checkPackages(fixture({}));
    expect(result.errors).toContain('packages/: required workspace scope does not exist');
  });

  it('fails when the directory exists but holds no package manifest', () => {
    const result = checkPackages(fixture({ 'packages/empty/notes.md': '# nothing\n' }));
    expect(result.errors).toContain('packages/: matched no package manifests');
  });

  it('accepts a package that follows the policy', () => {
    const result = checkPackages(
      fixture({ 'packages/thing/package.json': goodManifest, 'packages/thing/README.md': '# thing\n' }),
    );
    expect(result.errors).toEqual([]);
    expect(result.packages).toHaveLength(1);
  });

  it('refuses a published version, a missing README, a missing exports map and a version range', () => {
    const bad = JSON.stringify({
      name: '@aqar/thing',
      version: '1.2.3',
      private: false,
      dependencies: { '@aqar/ui': '^1.0.0' },
    });
    const result = checkPackages(fixture({ 'packages/thing/package.json': bad }));

    expect(result.errors).toContain(
      'packages/thing/package.json: "private" must be true; every package here is internal',
    );
    expect(result.errors).toContain(
      'packages/thing/package.json: version is "1.2.3"; an internal package stays at 0.0.0',
    );
    expect(result.errors).toContain(
      'packages/thing/package.json: no "exports" map; a package\'s public surface is explicit or it is not public',
    );
    expect(result.errors).toContain(
      'packages/thing/package.json: no README.md; a package states what it owns and what it does not do',
    );
    expect(result.errors).toContain(
      'packages/thing/package.json: dependencies: @aqar/ui is "^1.0.0", not "workspace:*"',
    );
  });

  it('holds every package in this repository to the policy', () => {
    const result = checkPackages();
    expect(result.errors).toEqual([]);
    // The scope is real: the eleven packages that existed plus the one this change adds.
    expect(result.packages.length).toBeGreaterThanOrEqual(12);
  });
});
