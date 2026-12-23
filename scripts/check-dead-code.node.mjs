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
    const templateLazy = join(features, 'template-lazy.ts');
    const jsxExpression = join(features, 'jsx-expression.ts');
    const jsxDead = join(features, 'jsx-dead.ts');
    writeFileSync(
      entry,
      [
        "import '../features/setup';",
        "import {\n  value,\n} from '@/features/aliased';",
        "export {\n  reexported,\n} from '@/features/reexported';",
        "const common = require('../features/common');",
        "void import('../features/lazy');",
        "const template = `prefix ${await import('../features/template-lazy')} suffix`;",
        "const jsx = <div>{import('../features/jsx-expression')}</div>;",
        "<p>import '../features/jsx-dead'</p>;",
        'void value;',
      ].join('\n'),
    );
    writeFileSync(sideEffect, 'export {};');
    writeFileSync(aliased, 'export const value = 1;');
    writeFileSync(reexported, 'export const reexported = true;');
    writeFileSync(lazy, 'export const lazy = true;');
    writeFileSync(common, 'module.exports = {};');
    writeFileSync(templateLazy, 'export const templateLazy = true;');
    writeFileSync(jsxExpression, 'export const jsxExpression = true;');
    writeFileSync(jsxDead, 'export const jsxDead = true;');

    const imported = collectImportedFiles(
      [entry, sideEffect, aliased, reexported, lazy, common, templateLazy, jsxExpression, jsxDead],
      appDir,
    );
    assert.equal(imported.has(sideEffect), true, 'side-effect import must count as a reference');
    assert.equal(imported.has(aliased), true, 'multiline import and configured @/* alias must resolve');
    assert.equal(imported.has(reexported), true, 'multiline re-export must count as a reference');
    assert.equal(imported.has(lazy), true, 'literal dynamic import must resolve');
    assert.equal(imported.has(common), true, 'literal CommonJS require must resolve');
    assert.equal(imported.has(templateLazy), true, 'dynamic import inside a template interpolation must resolve');
    assert.equal(imported.has(jsxExpression), true, 'imports in JSX expression containers must resolve');
    assert.equal(imported.has(jsxDead), false, 'import-like JSX text must not create a false dependency');
  } finally {
    rmSync(appDir, { recursive: true, force: true });
  }
});

test('dead-code resolver accepts JSONC comments around trailing commas', () => {
  const appDir = mkdtempSync(join(tmpdir(), 'aqar-dead-code-jsonc-'));
  try {
    const app = join(appDir, 'app');
    const features = join(appDir, 'features');
    mkdirSync(app, { recursive: true });
    mkdirSync(features, { recursive: true });
    writeFileSync(
      join(appDir, 'tsconfig.json'),
      `{
        // A comment before the config.
        "compilerOptions": {
          "baseUrl": ".",
          "paths": { "@/*": ["./*",], }, // a trailing comma, then a line comment
          /* and a block comment between the comma and the brace */
        },
      }`,
    );

    const entry = join(app, 'page.tsx');
    const aliased = join(features, 'aliased.ts');
    writeFileSync(entry, "import { value } from '@/features/aliased';\nvoid value;\n");
    writeFileSync(aliased, 'export const value = 1;');

    const imported = collectImportedFiles([entry, aliased], appDir);
    assert.equal(imported.has(aliased), true, 'a comment after a trailing comma must not invalidate the config');
  } finally {
    rmSync(appDir, { recursive: true, force: true });
  }
});

test('dead-code resolver counts imports inside template expressions and not text inside a template', () => {
  const appDir = mkdtempSync(join(tmpdir(), 'aqar-dead-code-template-'));
  try {
    const app = join(appDir, 'app');
    const features = join(appDir, 'features');
    mkdirSync(app, { recursive: true });
    mkdirSync(features, { recursive: true });
    writeFileSync(join(appDir, 'tsconfig.json'), '{ "compilerOptions": { "paths": { "@/*": ["./*"] } } }');

    const entry = join(app, 'page.ts');
    const lazy = join(features, 'lazy.ts');
    const quoted = join(features, 'quoted.ts');
    const common = join(features, 'common.ts');
    writeFileSync(
      entry,
      [
        "const lazy = `${await import('../features/lazy')}`;",
        "const common = `x${require('../features/common')}y`;",
        "const text = `import quoted from '../features/quoted'`;",
        'void lazy; void common; void text;',
      ].join('\n'),
    );
    writeFileSync(lazy, 'export const lazy = true;');
    writeFileSync(common, 'module.exports = {};');
    writeFileSync(quoted, 'export const quoted = true;');

    const imported = collectImportedFiles([entry, lazy, quoted, common], appDir);
    assert.equal(imported.has(lazy), true, 'a dynamic import inside a template expression must count');
    assert.equal(imported.has(common), true, 'a require inside a template expression must count');
    assert.equal(imported.has(quoted), false, 'import text inside a template is text, not an import');
  } finally {
    rmSync(appDir, { recursive: true, force: true });
  }
});

test('dead-code resolver ignores JSX text that looks like an import', () => {
  const appDir = mkdtempSync(join(tmpdir(), 'aqar-dead-code-jsx-'));
  try {
    const app = join(appDir, 'app');
    const features = join(appDir, 'features');
    mkdirSync(app, { recursive: true });
    mkdirSync(features, { recursive: true });
    writeFileSync(join(appDir, 'tsconfig.json'), '{ "compilerOptions": { "paths": { "@/*": ["./*"] } } }');

    const entry = join(app, 'page.tsx');
    const real = join(features, 'real.ts');
    const hidden = join(features, 'hidden.ts');
    writeFileSync(
      entry,
      [
        "import { real } from '../features/real';",
        'void real;',
        'export function Notice() {',
        "  return <p>import hidden from '../features/hidden'</p>;",
        '}',
      ].join('\n'),
    );
    writeFileSync(real, 'export const real = true;');
    writeFileSync(hidden, 'export const hidden = true;');

    const imported = collectImportedFiles([entry, real, hidden], appDir);
    assert.equal(imported.has(real), true, 'a real import in the same file must still count');
    assert.equal(imported.has(hidden), false, 'an import written as JSX text must not count');
  } finally {
    rmSync(appDir, { recursive: true, force: true });
  }
});
