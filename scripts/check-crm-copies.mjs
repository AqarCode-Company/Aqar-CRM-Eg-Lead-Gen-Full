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

function isExempt(filePath, exemptions = EXEMPT) {
  return Object.keys(exemptions).some((pattern) => {
    const escaped = pattern.split('*').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\const EXEMPT = {
  // firestoreHelpers.ts grows per app as slices need more of it; reviewed per app.
  'firestoreHelpers.ts': 'not tracked: each app extracts it in a different slice',
};')).join('.*');
    return new RegExp(`^${escaped}#!/usr/bin/env node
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
).test(filePath);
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

export function compareCrmCopies(files, root, tracked = TRACKED, exemptions = EXEMPT) {
  const problems = [];
  const exempted = [];

  for (const name of tracked) {
    const copies = files
      .filter((file) => file.endsWith(`/${name}`) || file.endsWith(`\\\\${name}`))
      .map((file) => ({
        path: relative(root, file).split(sep).join('/'),
        hash: createHash('sha256')
          .update(readFileSync(file, 'utf8').replace(/\\r\\n/g, '\\n'))
          .digest('hex'),
      }));
    const comparableCopies = copies.filter((copy) => {
      const exempt = isExempt(copy.path, exemptions);
      if (exempt) exempted.push(copy.path);
      return !exempt;
    });
    if (comparableCopies.length < 2) continue;
    const first = comparableCopies[0];
    for (const copy of comparableCopies.slice(1)) {
      if (copy.hash !== first.hash) {
        problems.push(`${name}: ${first.path} differs from ${copy.path}`);
      }
    }
  }

  return { problems, exempted };
}

const files = walk(appsDir);
const { problems, exempted } = compareCrmCopies(files, root);
for (const path of exempted) console.log(`exempt: ${path} - ${EXEMPT[path] ?? 'explicit app-specific exception'}`);
for (const [pattern, reason] of Object.entries(EXEMPT)) {
  if (pattern.includes('*')) console.log(`exemption rule: ${pattern} - ${reason}`);
}

if (problems.length > 0) {
  console.error(`crm copies drifted: ${problems.length}`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log('crm copies: identical');
