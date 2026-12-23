import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * `strict` was missing from both tsconfigs. It only held because the pinned compiler defaults it
 * on: the source is written for strict null checks, and switching them off produces 51 errors in
 * the server project and 59 in the app, so the code is strict-clean rather than strict-free.
 *
 * An implicit guarantee is one compiler bump or one hand-edited tsconfig away from being gone, and
 * its loss is silent: the same source still compiles, just with the checks removed. These cases read
 * the configuration the compiler itself resolves, so `extends` is followed rather than assumed.
 */
const tsc = join('node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');

function effectiveConfig(project: string, flags: string[] = []): { compilerOptions: Record<string, unknown>; files: string[] } {
  // Modern Node refuses to spawn a .cmd shim without a shell (the CVE-2024-27980 hardening),
  // so the Windows runner goes through cmd.exe while POSIX keeps the direct exec.
  const result = spawnSync(tsc, ['-p', project, '--showConfig', ...flags], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  expect(result.status, result.stderr).toBe(0);
  return JSON.parse(result.stdout) as { compilerOptions: Record<string, unknown>; files: string[] };
}

describe('the strict guarantee', () => {
  it('is declared in the config the server project inherits, not left to the compiler default', () => {
    const app = JSON.parse(readFileSync('tsconfig.json', 'utf8')) as { compilerOptions: Record<string, unknown> };
    expect(app.compilerOptions.strict).toBe(true);
  });

  it('resolves to strict for both projects', () => {
    const app = effectiveConfig('tsconfig.json');
    const server = effectiveConfig('tsconfig.server.json');

    expect(app.compilerOptions.strict).toBe(true);
    expect(app.compilerOptions.strictNullChecks).not.toBe(false);
    // The server config only sets types and include, so it inherits the guarantee through extends.
    expect(server.compilerOptions.strict).toBe(true);
    expect(server.compilerOptions.strictNullChecks).not.toBe(false);
  });

  it('reads the resolved value rather than a hardcoded expectation', () => {
    const loosened = effectiveConfig('tsconfig.server.json', ['--strict', 'false']);
    expect(loosened.compilerOptions.strict).toBe(false);
  });

  it('covers the server entry point and the api handlers', () => {
    const files = effectiveConfig('tsconfig.server.json').files;
    expect(files).toContain('./server.ts');
    expect(files.some((file) => file.startsWith('./api/'))).toBe(true);
  });
});
