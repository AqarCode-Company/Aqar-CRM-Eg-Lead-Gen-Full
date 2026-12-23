import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { collectImportedFiles } from './check-dead-code.mjs';

test('dead-code resolver reads JSONC and counts side-effect, multiline import and re-export, dynamic, require and tsconfig aliases', () => {
  const appDir = mkdtempSync(join(tmpdir(), 'aqar-dead-code-'));
  try {
    const app = join(appDir, 'app');
    const features = join(appDir, 'features');
    mkdirSync(app, { recursive: true });
    mkdirSync(features, { recursive: true });
    writeFileSync(
      join(appDir, 'tsconfig.json'),
      `{
        // The resolver must accept normal tsconfig JSONC.
        \"compilerOptions\": {
          \"moduleResolution\": \"Bundler\",
          \"baseUrl\": \".\",
          \"paths\": { \"@/*\": [\"./*\",], },
        },
      }`,
    );

    const entry = join(app, 'page.tsx');
    const sideEffect = join(features, 'setup.ts');
    const aliased = join(features, 'aliased.ts');
    const reexported = join(features, 'reexported.ts');
    const lazy = join(features, 'lazy.ts');
    const common = join(features, 'common.ts');
    writeFileSync(
      entry,
      [
        "import '../features/setup';",
        "import {\n  value,\n} from '@/features/aliased';",
        "export {\n  reexported,\n} from '@/features/reexported';",
        "const common = require('../features/common');",
        "void import('../features/lazy');",
        'void value;',
      ].join('\n'),
    );
    writeFileSync(sideEffect, 'export {};');
    writeFileSync(aliased, 'export const value = 1;');
    writeFileSync(reexported, 'export const reexported = true;');
    writeFileSync(lazy, 'export const lazy = true;');
    writeFileSync(common, 'module.exports = {};');

    const imported = collectImportedFiles([entry, sideEffect, aliased, reexported, lazy, common], appDir);
    assert.equal(imported.has(sideEffect), true, 'side-effect import must count as a reference');
    assert.equal(imported.has(aliased), true, 'multiline import and configured @/* alias must resolve');
    assert.equal(imported.has(reexported), true, 'multiline re-export must count as a reference');
    assert.equal(imported.has(lazy), true, 'literal dynamic import must resolve');
    assert.equal(imported.has(common), true, 'literal CommonJS require must resolve');
  } finally {
    rmSync(appDir, { recursive: true, force: true });
  }
});
