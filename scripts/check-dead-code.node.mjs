import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { collectImportedFiles } from './check-dead-code.mjs';

test('dead-code resolver counts side-effect, dynamic and tsconfig path-alias imports', () => {
  const appDir = mkdtempSync(join(tmpdir(), 'aqar-dead-code-'));
  try {
    const app = join(appDir, 'app');
    const features = join(appDir, 'features');
    mkdirSync(app, { recursive: true });
    mkdirSync(features, { recursive: true });
    writeFileSync(
      join(appDir, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          moduleResolution: 'Bundler',
          paths: { '@/*': ['./*'] },
        },
      }),
    );

    const entry = join(app, 'page.tsx');
    const sideEffect = join(features, 'setup.ts');
    const aliased = join(features, 'aliased.ts');
    const lazy = join(features, 'lazy.ts');
    writeFileSync(
      entry,
      [
        "import '../features/setup';",
        "import { value } from '@/features/aliased';",
        "void import('../features/lazy');",
        'void value;',
      ].join('\n'),
    );
    writeFileSync(sideEffect, 'export {};');
    writeFileSync(aliased, 'export const value = 1;');
    writeFileSync(lazy, 'export const lazy = true;');

    const imported = collectImportedFiles([entry, sideEffect, aliased, lazy], appDir);
    assert.equal(imported.has(sideEffect), true, 'side-effect import must count as a reference');
    assert.equal(imported.has(aliased), true, 'configured @/* alias must resolve');
    assert.equal(imported.has(lazy), true, 'literal dynamic import must resolve');
  } finally {
    rmSync(appDir, { recursive: true, force: true });
  }
});
