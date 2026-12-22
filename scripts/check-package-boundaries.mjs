#!/usr/bin/env node
/**
 * Package boundary guard for the multi-app workspace.
 *
 * Rules it enforces (from Issue #203):
 *   - no application imports another application;
 *   - no package imports an application;
 *   - a workspace package may only import a package it declares in its own package.json;
 *   - imports go through the target's declared exports, never into its internals;
 *   - no relative import escapes into another workspace package or app.
 *
 * It scans apps/ and packages/ only; the legacy root application is not part of the workspace
 * graph yet.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const ROOT = process.cwd();
const GROUP_DIRS = ['apps', 'packages'];

const scopeErrors = [];

function readPackages() {
  const found = [];
  for (const group of GROUP_DIRS) {
    const groupDir = join(ROOT, group);
    if (!existsSync(groupDir)) {
      scopeErrors.push(`${group}/: required workspace scope does not exist`);
      continue;
    }
    let groupCount = 0;
    for (const name of readdirSync(groupDir)) {
      const dir = join(groupDir, name);
      if (!statSync(dir).isDirectory()) continue;
      const manifestPath = join(dir, 'package.json');
      if (!existsSync(manifestPath)) continue;
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
      found.push({ dir, group, name: manifest.name, manifest });
      groupCount += 1;
    }
    if (groupCount === 0) scopeErrors.push(`${group}/: workspace scope matched no package manifests`);
  }
  return found;
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (['node_modules', '.next', 'dist', '.turbo', 'coverage'].includes(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx?|mjs|cjs|js|css)$/.test(entry)) out.push(full);
  }
  return out;
}

const packages = readPackages();
const byName = new Map(packages.map((entry) => [entry.name, entry]));
const violations = [...scopeErrors];

function allowedEntries(target) {
  const exported = target.manifest.exports;
  if (!exported) return ['.'];
  if (typeof exported === 'string') return ['.'];
  return Object.keys(exported);
}

function checkSpecifier(file, importer, declared, specifier) {
  const where = relative(ROOT, file);
  if (specifier.startsWith('.')) {
    const target = resolve(dirname(file), specifier);
    for (const other of packages) {
      if (other === importer) continue;
      if (target === other.dir || target.startsWith(other.dir + sep)) {
        violations.push(`${where}: relative import into ${other.name} (${specifier})`);
      }
    }
    return;
  }
  if (!specifier.startsWith('@aqar/')) return;
  const [scope, name, ...rest] = specifier.split('/');
  const targetName = `${scope}/${name}`;
  const target = byName.get(targetName);
  if (!target) {
    violations.push(`${where}: unknown workspace package ${targetName}`);
    return;
  }
  if (target.group === 'apps') {
    violations.push(`${where}: imports another application ${targetName}`);
    return;
  }
  if (!declared.has(targetName)) {
    violations.push(`${where}: ${targetName} is not declared in its package.json`);
  }
  const subpath = rest.length ? `./${rest.join('/')}` : '.';
  const entries = allowedEntries(target);
  const matched = entries.some((entry) =>
    entry.endsWith('*') ? subpath.startsWith(entry.slice(0, -1)) : entry === subpath,
  );
  if (!matched) {
    violations.push(`${where}: ${specifier} is not a declared export of ${targetName}`);
  }
}

const SPECIFIER = /(?:from\s*|import\s*\(\s*|import\s*|require\(\s*|@import\s+)(['"])([^'"]+)\1/g;

for (const entry of packages) {
  const declared = new Set([
    ...Object.keys(entry.manifest.dependencies ?? {}),
    ...Object.keys(entry.manifest.devDependencies ?? {}),
    ...Object.keys(entry.manifest.peerDependencies ?? {}),
  ]);
  for (const file of walk(entry.dir)) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(SPECIFIER)) checkSpecifier(file, entry, declared, match[2]);
  }
  const tsconfig = join(entry.dir, 'tsconfig.json');
  if (existsSync(tsconfig)) {
    const source = readFileSync(tsconfig, 'utf8');
    for (const match of source.matchAll(/"extends"\s*:\s*"([^"]+)"/g)) {
      checkSpecifier(tsconfig, entry, declared, match[1]);
    }
  }
}

if (violations.length) {
  console.error(`package boundaries: ${violations.length} violation(s)`);
  for (const violation of violations) console.error(`  - ${violation}`);
  process.exit(1);
}
console.log(`package boundaries: clean (${packages.length} workspace packages)`);
