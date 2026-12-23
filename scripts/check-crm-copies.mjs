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
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const appsDir = join(root, 'apps');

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
};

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

const files = walk(appsDir);
const problems = [];

for (const tracked of TRACKED) {
  const copies = files
    .filter((file) => file.endsWith(sep + tracked) || file.endsWith('/' + tracked))
    .map((file) => ({
      path: relative(root, file).split(sep).join('/'),
      hash: createHash('sha256')
        .update(readFileSync(file, 'utf8').replace(/\r\n/g, '\n'))
        .digest('hex'),
    }))
    .filter((copy) => !isExempt(copy.path));
  if (copies.length < 2) continue;
  const first = copies[0];
  for (const copy of copies.slice(1)) {
    if (copy.hash !== first.hash) {
      problems.push(tracked + ': ' + first.path + ' differs from ' + copy.path);
    }
  }
}

for (const [pattern, reason] of Object.entries(EXEMPT)) {
  console.log(`exemption rule: ${pattern} - ${reason}`);
}

if (problems.length > 0) {
  console.error(`crm copies drifted: ${problems.length}`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log('crm copies: identical');
