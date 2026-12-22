import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const script = join(process.cwd(), 'scripts', 'check-package-boundaries.mjs');

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'aqar-boundaries-'));
  for (const [path, content] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}

const manifest = (name: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ name, version: '0.0.0', ...extra });

const run = (root: string) => spawnSync('node', [script], { cwd: root, encoding: 'utf8' });

describe('package boundary guard', () => {
  it('fails when either workspace scope matches no package manifests', () => {
    const root = fixture({
      'apps/.keep': '',
      'packages/ui/package.json': manifest('@aqar/ui'),
      'packages/ui/index.ts': 'export const x = 1;\\n',
    });
    const result = run(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('apps/: workspace scope matched no package manifests');

    const noPackages = fixture({ 'apps/web/package.json': manifest('@aqar/web'), 'packages/.keep': '' });
    const missingPackages = run(noPackages);
    expect(missingPackages.status).toBe(1);
    expect(missingPackages.stderr).toContain('packages/: workspace scope matched no package manifests');
  });

  it('accepts declared imports through a package export', () => {
    const root = fixture({
      'packages/ui/package.json': manifest('@aqar/ui', { exports: { './index.ts': './index.ts' } }),
      'packages/ui/index.ts': 'export const x = 1;\n',
      'apps/web/package.json': manifest('@aqar/web', { dependencies: { '@aqar/ui': 'workspace:*' } }),
      'apps/web/page.ts': "import { x } from '@aqar/ui/index.ts';\n",
    });
    const result = run(root);
    expect(result.status, result.stderr).toBe(0);
  });

  it('refuses an application importing another application', () => {
    const root = fixture({
      'apps/web/package.json': manifest('@aqar/web'),
      'apps/web/page.ts': "import '@aqar/other';\n",
      'apps/other/package.json': manifest('@aqar/other'),
    });
    const result = run(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('imports another application');
  });

  it('refuses an undeclared package and a non-exported subpath', () => {
    const root = fixture({
      'packages/ui/package.json': manifest('@aqar/ui', { exports: { './index.ts': './index.ts' } }),
      'packages/ui/index.ts': 'export const x = 1;\n',
      'apps/web/package.json': manifest('@aqar/web'),
      'apps/web/page.ts': "import '@aqar/ui/index.ts';\nimport '@aqar/ui/private.ts';\n",
    });
    const result = run(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('is not declared in its package.json');
    expect(result.stderr).toContain('is not a declared export');
  });

  it('refuses a dynamic import of a non-exported package subpath', () => {
    const root = fixture({
      'packages/ui/package.json': manifest('@aqar/ui', { exports: { './index.ts': './index.ts' } }),
      'packages/ui/index.ts': 'export const x = 1;',
      'apps/web/package.json': manifest('@aqar/web', { dependencies: { '@aqar/ui': 'workspace:*' } }),
      'apps/web/page.ts': "void import('@aqar/ui/private.ts');",
    });
    const result = run(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('is not a declared export');
  });

  it('refuses a relative import that escapes into another package', () => {
    const root = fixture({
      'packages/ui/package.json': manifest('@aqar/ui'),
      'packages/ui/index.ts': 'export const x = 1;\n',
      'apps/web/package.json': manifest('@aqar/web'),
      'apps/web/page.ts': "import '../../packages/ui/index';\n",
    });
    const result = run(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('relative import into @aqar/ui');
  });
});
