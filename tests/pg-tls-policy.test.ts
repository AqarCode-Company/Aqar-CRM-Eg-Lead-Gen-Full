import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pgConnectionOptions } from '../api/_lib/pgConnectionOptions.js';

/**
 * One TLS rule for every PostgreSQL connection, and no second answer.
 *
 * `api/_lib/pgConnectionOptions.js` decides whether a connection uses TLS and whether the
 * certificate is verified. Two ways of defeating it have already existed in this repository: a
 * script that passed `ssl: { rejectUnauthorized: false }` directly, which accepts any certificate
 * for whatever host the URL names, and a URL that carries `host=` or `sslmode` in its query string,
 * which the driver reads for itself.
 *
 * The first half of this file tests the rule. The second half reads the tree and fails if any source
 * file opens a connection outside it, so the rule cannot be quietly bypassed by the next script.
 */
const ROOT = process.cwd();
// Every directory that can open a connection. `worker` is here because #299 serves `api/` from a
// Cloudflare Worker through its own driver: a connection can now be built in a place that did not
// exist when this guard was written.
const SOURCE_DIRS = ['api', 'scripts', 'src', 'tests', 'e2e', 'apps', 'packages', 'worker'];
const SOURCE = /\.(ts|tsx|mts|cts|js|mjs|cjs)$/;

function sourceFiles(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, found);
    else if (SOURCE.test(entry.name)) found.push(full);
  }
  return found;
}

const files = SOURCE_DIRS.flatMap((dir) => {
  try {
    return statSync(join(ROOT, dir)).isDirectory() ? sourceFiles(join(ROOT, dir)) : [];
  } catch {
    return [];
  }
});

describe('the PostgreSQL TLS rule', () => {
  it('turns TLS off only on loopback with no sslmode, or an explicit disable there', () => {
    expect(pgConnectionOptions('postgresql://postgres:postgres@localhost:5432/db').ssl).toBe(false);
    expect(pgConnectionOptions('postgresql://postgres:postgres@127.0.0.1:5432/db').ssl).toBe(false);
    expect(pgConnectionOptions('postgresql://postgres:postgres@[::1]:5432/db').ssl).toBe(false);
    expect(pgConnectionOptions('postgresql://postgres:postgres@localhost:5432/db?sslmode=disable').ssl).toBe(false);
  });

  it('verifies the certificate for every remote host, whatever the URL asks for', () => {
    for (const mode of ['', '?sslmode=disable', '?sslmode=require', '?sslmode=no-verify', '?sslmode=prefer']) {
      expect(pgConnectionOptions(`postgresql://u:p@db.example.com:5432/x${mode}`).ssl).toEqual({ rejectUnauthorized: true });
    }
    // Loopback with a mode that asks for TLS gets TLS, not the plaintext shortcut.
    expect(pgConnectionOptions('postgresql://u:p@localhost:5432/x?sslmode=require').ssl).toEqual({ rejectUnauthorized: true });
  });

  it('strips sslmode, so the driver cannot read it for itself', () => {
    const { connectionString } = pgConnectionOptions('postgresql://u:p@db.example.com:5432/x?sslmode=disable&application_name=app');
    expect(connectionString).not.toContain('sslmode');
    expect(connectionString).toContain('application_name=app');
  });

  it('refuses a URL that moves the host, or carries TLS material, into the query string', () => {
    expect(() => pgConnectionOptions('postgresql://u:p@db.example.com/x?host=localhost')).toThrow(/authority/);
    for (const parameter of ['sslcert', 'sslkey', 'sslrootcert']) {
      expect(() => pgConnectionOptions(`postgresql://u:p@db.example.com/x?${parameter}=/tmp/f`)).toThrow(/configure TLS material/);
    }
  });

  it('is the only TLS answer in the tree: no source file disables verification', () => {
    // This file names the pattern it forbids, so it is not its own evidence.
    const self = join(ROOT, 'tests/pg-tls-policy.test.ts');
    const offenders = files
      .filter((file) => file !== self)
      .filter((file) => /rejectUnauthorized:\s*false/.test(readFileSync(file, 'utf8')));
    expect(offenders.map((file) => relative(ROOT, file))).toEqual([]);
    // Both tests read the whole source tree, which on a loaded or CI machine takes more than the
    // default 5s. The scan is the point of the test, so give it an explicit budget.
  }, 60_000);

  it('is the only TLS answer in the tree: no source file hands a raw URL to a pg client', () => {
    // `new pg.Client({ connectionString: ... })` without the shared options lets the driver read
    // sslmode from the URL. The shared builder is the only constructor input allowed.
    const offenders: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      for (const line of source.split('\n')) {
        if (!/new (pg\.)?(Client|Pool)\(\s*\{\s*connectionString/.test(line)) continue;
        // Tests and fixtures that point at a throwaway local database are allowed to keep it simple.
        if (/localhost|127\.0\.0\.1/.test(line)) continue;
        if (file.includes('/tests/') || file.endsWith('.test.ts')) continue;
        offenders.push(`${relative(ROOT, file)}: ${line.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  }, 60_000);
});
