#!/usr/bin/env node
/**
 * Dead-file check for the Next apps.
 *
 * Every app owns its features, and each app intentionally carries its own copy
 * of the CRM layer, so a file is dead only when nothing inside the same app
 * imports it. This mirrors the boundary policy: cross-app reachability is a
 * violation, not a lifeline.
 *
 * Entries are the app router files (app/**). A features file is reported when
 * no other file in the app imports it. Tests, workers (loaded via
 * `new Worker(new URL(...))`) and declaration files are excluded because their
 * loading is not an import statement.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const appsDir = join(root, 'apps');

const CODE = /\.(ts|tsx)$/;
const EXCLUDED = [/\.test\.tsx?$/, /\.worker\.ts$/, /\.d\.ts$/];

/**
 * Files kept intentionally without an in-app importer, with the reason.
 * AssistantWidget is the floating assistant, mounted by the legacy global
 * shell; the Next shell integration is a later platform slice.
 */
const IGNORED = new Set(['growth-operations/features/assistant/AssistantWidget.tsx']);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next') continue;
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full, out);
    else if (CODE.test(name) && !EXCLUDED.some((re) => re.test(name))) out.push(full);
  }
  return out;
}

function resolveImport(fromFile, spec) {
  const base = resolve(fromFile, '..', spec);
  const candidates = [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')];
  for (const candidate of candidates) {
    try {
      if (statSync(candidate).isFile()) return candidate;
    } catch {
      // not this candidate
    }
  }
  return null;
}

const problems = [];
for (const app of readdirSync(appsDir)) {
  const appDir = join(appsDir, app);
  try {
    if (!statSync(join(appDir, 'app')).isDirectory()) continue;
  } catch {
    continue;
  }
  const files = walk(appDir);
  const imported = new Set();
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    // Static imports (either quote style) and dynamic import('./X') used by lazy routes.
    const specs = [
      ...source.matchAll(/from\s+['"](\.[^'"]+)['"]/g),
      ...source.matchAll(/import\(\s*['"](\.[^'"]+)['"]\s*\)/g),
    ];
    for (const match of specs) {
      const target = resolveImport(file, match[1]);
      if (target) imported.add(target);
    }
  }
  for (const file of files) {
    const rel = relative(appDir, file);
    if (!rel.startsWith(`features${sep}`)) continue;
    if (!imported.has(file)) {
      const id = `${app}/${rel.split(sep).join('/')}`;
      if (!IGNORED.has(id)) problems.push(id);
    }
  }
}

if (problems.length > 0) {
  console.error(`dead files: ${problems.length} not imported by anything in their app`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log('dead files: clean');
