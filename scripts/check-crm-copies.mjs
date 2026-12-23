#!/usr/bin/env node
/**
 * Drift guard for the CRM layer each app carries.
 *
 * The boundary rule forbids app-to-app imports, so every app owns a copy of the
 * shared CRM helpers. A fix applied to one copy and forgotten in another is the
 * failure this catches: listed files must be byte-identical (modulo line
 * endings) in every app that has them. Intentional differences belong in
 * EXEMPT with a reason, not in silence.
 *
 *   node scripts/check-crm-copies.mjs
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';


/** Files that must be identical wherever they exist. */
const TRACKED = [
  'phone.ts',
  'location.ts',
  'export-utils.ts',
  'firestoreErrors.ts',
  'company-query.ts',
  'companyUpdateDiff.ts',
];

/** Per-app exceptions, with the reason. */
const EXEMPT = {
  // firestoreHelpers.ts grows per app as slices need more of it; reviewed per app.
  'apps/*/features/crm/firestoreHelpers.ts': 'each app extracts it in a different slice',
  // The server's slice of the same helper: it wraps the admin SDK, so it is not a copy of the
  // browser one and cannot be held byte-identical to it.
  'src/services/firestoreHelpers.ts': 'the server slice wraps the admin SDK, not the client SDK',
  // The app copies re-export the shared package; the root app still carries the local
  // implementation it had before the extraction, so the two are not copies of one file.
  'src/lib/phone.ts': 'the root app carries the pre-extraction implementation; the apps re-export @aqar/shared-utils',
};

/**
 * Whether a copy is exempt, by exact path or by a `*` pattern.
 *
 * @param {string} filePath
 * @param {Record<string, string>} [exemptions]
 */
export function isExempt(filePath, exemptions = EXEMPT) {
  return Object.keys(exemptions).some((pattern) => {
    const [before, after] = pattern.split('*');
    if (after === undefined) return filePath === pattern;
    return filePath.startsWith(before) && filePath.endsWith(after);
  });
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next') continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

/**
 * The bytes of a copy that must match, with line endings and module specifiers normalised.
 *
 * Each tree imports its own neighbours - the root app has `./normalization` and `../types/crm`,
 * an app has `@aqar/shared-utils` and `./types` - so a byte comparison that kept the specifiers
 * would report every copy as drifted and teach everyone to ignore the guard. What has to agree is
 * the code, so the specifier is the one thing replaced.
 *
 * @param {string} text
 */
export function copyBody(text) {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/(\bfrom\s*)(['"])[^'"]+\2/g, "$1'<module>'")
    .replace(/(\bimport\s*)(['"])[^'"]+\2/g, "$1'<module>'");
}

/**
 * @param {string[]} files absolute paths of the copies to compare
 * @param {string} root
 * @param {string[]} [tracked]
 * @param {Record<string, string>} [exemptions]
 */
export function compareCrmCopies(files, root, tracked = TRACKED, exemptions = EXEMPT) {
  const problems = [];
  for (const name of tracked) {
    const copies = files
      .filter((file) => file.endsWith(sep + name) || file.endsWith('/' + name))
      .map((file) => ({
        path: relative(root, file).split(sep).join('/'),
        hash: createHash('sha256').update(copyBody(readFileSync(file, 'utf8'))).digest('hex'),
      }))
      .filter((copy) => !isExempt(copy.path, exemptions));
    if (copies.length < 2) continue;
    const first = copies[0];
    for (const copy of copies.slice(1)) {
      if (copy.hash !== first.hash) problems.push(name + ': ' + first.path + ' differs from ' + copy.path);
    }
  }
  return { problems };
}

/**
 * The trees that hold copies of the CRM layer.
 *
 * `src` is the copy the deployed root app actually runs, so a guard that watched only `apps` would
 * report `identical` while the shipped copy drifted - which is exactly what it did: the root
 * `src/lib/location.ts` was a fix ahead of both app copies and nothing said so.
 */
const COPY_ROOTS = ['apps', 'src'];

export function checkCrmCopies(root = resolve(import.meta.dirname, '..')) {
  const files = [];
  for (const dir of COPY_ROOTS) {
    const full = join(root, dir);
    if (!existsSync(full)) continue;
    walk(full, files);
  }
  return compareCrmCopies(files, root);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  for (const [pattern, reason] of Object.entries(EXEMPT)) {
    console.log('exemption rule: ' + pattern + ' - ' + reason);
  }
  const { problems } = checkCrmCopies();
  if (problems.length > 0) {
    console.error('crm copies drifted: ' + problems.length);
    for (const problem of problems) console.error('  - ' + problem);
    process.exitCode = 1;
  } else {
    console.log('crm copies: identical');
  }
}
