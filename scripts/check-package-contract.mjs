#!/usr/bin/env node
/**
 * The workspace package contract.
 *
 * Every package under `packages/` is internal: private, at `0.0.0`, consumed through `workspace:*`,
 * documented by a README that says what it owns and what it deliberately does not, and exported
 * through an explicit `exports` map rather than a bare path. The versioning policy in
 * `docs/engineering/versioning.md` is the rule; this is the check that makes it true.
 *
 * It fails loudly on an empty scope: a guard that passes because it found no packages is the defect
 * it exists to catch.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.cwd();
const INTERNAL_VERSION = '0.0.0';

/** Every `@aqar/*` dependency a package declares must be a workspace link, never a version range. */
function workspaceRangeViolations(manifest) {
  const violations = [];
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    const declared = manifest[field];
    if (!declared || typeof declared !== 'object') continue;
    for (const [name, range] of Object.entries(declared)) {
      if (!name.startsWith('@aqar/')) continue;
      if (range === 'workspace:*') continue;
      violations.push(`${field}: ${name} is "${String(range)}", not "workspace:*"`);
    }
  }
  return violations;
}

export function checkPackages(root = ROOT) {
  const packagesDir = join(root, 'packages');
  const errors = [];
  const packages = [];

  if (!existsSync(packagesDir)) {
    return { packages, errors: ['packages/: required workspace scope does not exist'] };
  }

  for (const name of readdirSync(packagesDir).sort()) {
    const dir = join(packagesDir, name);
    if (!statSync(dir).isDirectory()) continue;
    const manifestPath = join(dir, 'package.json');
    if (!existsSync(manifestPath)) continue;

    const where = relative(root, manifestPath).split('\\').join('/');
    let manifest;
    try {
      manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    } catch {
      errors.push(`${where}: not valid JSON`);
      continue;
    }

    packages.push({ dir, name, manifest });

    if (manifest.private !== true) {
      errors.push(`${where}: "private" must be true; every package here is internal`);
    }
    if (manifest.version !== INTERNAL_VERSION) {
      errors.push(
        `${where}: version is "${String(manifest.version)}"; an internal package stays at ${INTERNAL_VERSION}`,
      );
    }
    if (!manifest.name || !manifest.name.startsWith('@aqar/')) {
      errors.push(`${where}: name must be scoped @aqar/<capability>`);
    }
    const exportsMap = manifest.exports;
    if (!exportsMap || typeof exportsMap !== 'object' || Object.keys(exportsMap).length === 0) {
      errors.push(`${where}: no "exports" map; a package's public surface is explicit or it is not public`);
    }
    if (!existsSync(join(dir, 'README.md'))) {
      errors.push(`${where}: no README.md; a package states what it owns and what it does not do`);
    }
    for (const violation of workspaceRangeViolations(manifest)) {
      errors.push(`${where}: ${violation}`);
    }
  }

  if (packages.length === 0) {
    errors.push('packages/: matched no package manifests');
  }

  return { packages, errors };
}

function main() {
  const { packages, errors } = checkPackages();
  if (errors.length > 0) {
    console.error(`package contract failed (${errors.length} issue(s)):`);
    for (const error of errors) console.error(`  - ${error}`);
    process.exit(1);
  }
  console.log(`package contract: clean (${packages.length} packages)`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
