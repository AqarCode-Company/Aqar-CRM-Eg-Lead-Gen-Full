import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The functions are ESM, so Node resolves every import exactly as written: a relative import
 * without its emitted .js extension does not resolve, the module never loads, and the function
 * dies at import with FUNCTION_INVOCATION_FAILED — every route that shares it, health included.
 * That is what took production down on 2026-12-17. This test keeps it from coming back.
 */
function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (path.endsWith('.ts')) out.push(path);
  }
  return out;
}

describe('function imports', () => {
  it('gives every relative import its emitted .js extension', () => {
    const offenders: string[] = [];
    for (const file of walk('api')) {
      // Tests run under the bundler, never inside a deployed function.
      if (file.endsWith('.test.ts')) continue;
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/from\s+'(\.[^']*)'/g)) {
        const specifier = match[1];
        if (!specifier.endsWith('.js') && !specifier.endsWith('.json')) {
          offenders.push(`${file}: ${specifier}`);
        }
      }
      for (const match of source.matchAll(/import\s*\(\s*'(\.[^']*)'\s*\)/g)) {
        const specifier = match[1];
        if (!specifier.endsWith('.js') && !specifier.endsWith('.json')) {
          offenders.push(`${file}: dynamic ${specifier}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('points every relative import at a file that exists', () => {
    // The other half of the outage above: an import with the right extension that names a module
    // nobody wrote compiles, passes the bundler, and dies on the deployed function at import time.
    const offenders: string[] = [];
    for (const file of walk('api')) {
      if (file.endsWith('.test.ts')) continue;
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/from\s+'(\.[^']*)'/g)) {
        const specifier = match[1];
        const target = resolve(dirname(file), specifier);
        const asSource = target.replace(/\.js$/, '.ts');
        if (!existsSync(target) && !existsSync(asSource)) offenders.push(`${file}: ${specifier}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('loads no configuration at module scope, so a missing variable cannot crash a function', () => {
    const offenders: string[] = [];
    for (const file of walk('api')) {
      if (file.endsWith('.test.ts')) continue;
      const lines = readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, index) => {
        const atTopLevel = /^(const|let|var|export const)\s/.test(line);
        if (atTopLevel && /process\.env|getDbPool\(\)|throw new Error/.test(line)) {
          offenders.push(`${file}:${index + 1}: ${line.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});
