import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * AuthUser is declared once.
 *
 * `authenticateRequest` in api/_lib/db.ts is what enforces `emailVerified`: the verifier returns
 * AuthUser and refuses to proceed without that field. A consumer that declares its own narrowed
 * copy - `{ uid: string }` - still type-checks, because the narrowed type never claimed to have
 * the field. That is how the duplication stayed invisible: assistantEval.ts and assistantSkills.ts
 * each carried `{ uid: string }` while assistant.ts carried the full shape, so three declarations
 * of one contract drifted apart with no error anywhere.
 *
 * The danger is not the copy itself, it is what the copy permits. A value typed by a narrowed copy
 * is structurally assignable to the full AuthUser only if it happens to carry the fields, and the
 * compiler will not complain when it does not: `emailVerified` reads as `undefined`, which is falsy,
 * which the verifier treats as "not verified". Passing one of those values into any function that
 * expects the real AuthUser is therefore a silent authorization failure, not a type error.
 *
 * The type belongs next to the thing that enforces it, and every consumer imports it.
 */

const ROOT = process.cwd();
const SCANNED = ['api', 'src', 'scripts', 'tests', 'e2e', 'server.ts'];
const SKIP = new Set(['node_modules', '.git', 'dist', 'coverage', 'build']);

function sourceFiles(target: string): string[] {
  const full = join(ROOT, target);
  let stat;
  try {
    stat = statSync(full);
  } catch {
    return [];
  }
  if (stat.isFile()) return /\.tsx?$/.test(target) ? [full] : [];
  return readdirSync(full).flatMap((entry) => {
    if (SKIP.has(entry)) return [];
    return sourceFiles(join(target, entry));
  });
}

const FILES = SCANNED.flatMap(sourceFiles);
const DECLARATION = /^\s*(?:export\s+)?(?:interface|type)\s+AuthUser\b/m;

describe('the AuthUser contract', () => {
  it('is declared exactly once, in api/_lib/db.ts, next to the verifier that enforces it', () => {
    const declarations = FILES.filter((file) => DECLARATION.test(readFileSync(file, 'utf8'))).map((file) =>
      relative(ROOT, file).split(sep).join('/'),
    );
    expect(
      declarations,
      'AuthUser must have one declaration, in api/_lib/db.ts where authenticateRequest enforces it. ' +
        'A second copy drifts: the narrowed `{ uid: string }` copies that existed here dropped ' +
        '`emailVerified`, and the verifier refuses to proceed without it. Import the type instead of ' +
        'declaring a local shape.',
    ).toEqual(['api/_lib/db.ts']);
  });

  it('keeps the field the verifier refuses to proceed without', () => {
    const db = readFileSync(join(ROOT, 'api/_lib/db.ts'), 'utf8');
    expect(db, 'the canonical AuthUser must carry emailVerified: boolean').toMatch(
      /export interface AuthUser \{[^}]*emailVerified: boolean/,
    );
  });
});
