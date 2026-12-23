#!/usr/bin/env node
/**
 * Dead-file check for the Next apps.
 *
 * A feature file is dead only when nothing inside its own app imports it.
 * Module references are parsed with TypeScript and resolved with that app's
 * tsconfig, so side-effect imports, dynamic imports and path aliases count.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

const root = resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const appsDir = join(root, 'apps');
const CODE = /\.(ts|tsx)$/;
const EXCLUDED = [/\.test\.tsx?$/, /\.worker\.ts$/, /\.d\.ts$/];
const IGNORED = new Set(['growth-operations/features/assistant/AssistantWidget.tsx']);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next') continue;
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full, out);
    else if (CODE.test(name) && !EXCLUDED.some((pattern) => pattern.test(name))) out.push(resolve(full));
  }
  return out;
}

function parseJsonConfig(fileName) {
  const source = readFileSync(fileName, 'utf8').replace(/^\\uFEFF/, '');
  let json = '';
  let inString = false;
  let escaped = false;
  let lineComment = false;
  let blockComment = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];

    if (lineComment) {
      if (char === '\\n') {
        lineComment = false;
        json += char;
      }
      continue;
    }
    if (blockComment) {
      if (char === '*' && next === '/') {
        blockComment = false;
        index += 1;
      } else if (char === '\\n') {
        json += char;
      }
      continue;
    }
    if (inString) {
      json += char;
      if (escaped) escaped = false;
      else if (char === '\\\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      json += char;
    } else if (char === '/' && next === '/') {
      lineComment = true;
      index += 1;
    } else if (char === '/' && next === '*') {
      blockComment = true;
      index += 1;
    } else if (char === ',') {
      let lookahead = index + 1;
      while (/\\s/.test(source[lookahead] ?? '')) lookahead += 1;
      if (source[lookahead] !== '}' && source[lookahead] !== ']') json += char;
    } else {
      json += char;
    }
  }

  try {
    return JSON.parse(json);
  } catch (error) {
    throw new Error('Invalid TypeScript config ' + fileName + ': ' + String(error));
  }
}

function resolveExtendedConfig(specifier, configDir) {
  if (specifier.startsWith('.') || specifier.startsWith('/')) {
    const candidate = resolve(configDir, specifier);
    return extname(candidate) ? candidate : candidate + '.json';
  }
  try {
    return require.resolve(specifier, { paths: [configDir, root] });
  } catch (error) {
    throw new Error('Cannot resolve tsconfig extends "' + specifier + '" from ' + configDir + ': ' + String(error));
  }
}

/** Load inherited compiler options without relying on TypeScript's removed JS compiler host APIs. */
function readAppCompilerOptions(appDir) {
  const visited = new Set();

  function load(configPath) {
    const absolutePath = resolve(configPath);
    if (visited.has(absolutePath)) {
      throw new Error('Circular TypeScript config extends: ' + absolutePath);
    }
    visited.add(absolutePath);

    const config = parseJsonConfig(absolutePath);
    const configDir = dirname(absolutePath);
    const parents = config.extends
      ? (Array.isArray(config.extends) ? config.extends : [config.extends])
      : [];

    let compilerOptions = {};
    let baseUrl = null;
    let pathsBase = configDir;

    for (const parent of parents) {
      const inherited = load(resolveExtendedConfig(parent, configDir));
      compilerOptions = { ...compilerOptions, ...inherited.compilerOptions };
      baseUrl = inherited.baseUrl;
      pathsBase = inherited.pathsBase;
    }

    const own = config.compilerOptions ?? {};
    if (own.baseUrl !== undefined) {
      baseUrl = resolve(configDir, own.baseUrl);
      if (own.paths === undefined && compilerOptions.paths) pathsBase = baseUrl;
    }
    if (own.paths !== undefined) pathsBase = baseUrl ?? configDir;

    compilerOptions = { ...compilerOptions, ...own };
    visited.delete(absolutePath);
    return { compilerOptions, baseUrl, pathsBase };
  }

  const loaded = load(join(appDir, 'tsconfig.json'));
  return {
    paths: loaded.compilerOptions.paths ?? {},
    baseUrl: loaded.baseUrl,
    pathsBase: loaded.pathsBase,
  };
}

function matchPathPattern(pattern, specifier) {
  const wildcard = pattern.indexOf('*');
  if (wildcard === -1) return specifier === pattern ? '' : null;

  const prefix = pattern.slice(0, wildcard);
  const suffix = pattern.slice(wildcard + 1);
  if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) return null;
  if (specifier.length < prefix.length + suffix.length) return null;
  return specifier.slice(prefix.length, specifier.length - suffix.length);
}

function moduleCandidates(basePath) {
  const base = resolve(basePath);
  const extension = extname(base);
  const candidates = [base];

  if (extension === '.js') candidates.push(base.slice(0, -3) + '.ts', base.slice(0, -3) + '.tsx');
  else if (extension === '.mjs') candidates.push(base.slice(0, -4) + '.mts');
  else if (extension === '.cjs') candidates.push(base.slice(0, -4) + '.cts');
  else if (!extension) {
    for (const suffix of ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']) {
      candidates.push(base + suffix);
    }
    for (const suffix of ['index.ts', 'index.tsx', 'index.mts', 'index.cts', 'index.js', 'index.jsx']) {
      candidates.push(join(base, suffix));
    }
  }

  return candidates;
}

function resolveAppImport(specifier, fromFile, config, appFiles) {
  const bases = [];
  if (specifier.startsWith('.') || specifier.startsWith('/')) {
    bases.push(resolve(dirname(fromFile), specifier));
  } else {
    const patterns = Object.keys(config.paths).sort((left, right) => right.length - left.length);
    for (const pattern of patterns) {
      const wildcardValue = matchPathPattern(pattern, specifier);
      if (wildcardValue === null) continue;
      for (const target of config.paths[pattern] ?? []) {
        const mapped = target.replace('*', wildcardValue);
        bases.push(resolve(config.pathsBase, mapped));
      }
    }
    if (config.baseUrl) bases.push(resolve(config.baseUrl, specifier));
  }

  for (const base of bases) {
    for (const candidate of moduleCandidates(base)) {
      const normalized = resolve(candidate);
      if (appFiles.has(normalized)) return normalized;
    }
  }
  return null;
}

/** Collect statically resolvable module references from a TypeScript source file. */
export function collectModuleSpecifiers(source, fileName) {
  const scriptKind = fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, scriptKind);
  const specifiers = [];

  function visit(node) {
    // Includes normal imports, side-effect imports, and re-exports.
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      specifiers.push(node.moduleSpecifier.text);
    }

    // Lazy imports and CommonJS require calls with literal module names.
    if (
      ts.isCallExpression(node) &&
      node.arguments.length === 1 &&
      ts.isStringLiteralLike(node.arguments[0]) &&
      (
        node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require')
      )
    ) {
      specifiers.push(node.arguments[0].text);
    }

    // TypeScript import-equals declarations.
    if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      node.moduleReference.expression &&
      ts.isStringLiteralLike(node.moduleReference.expression)
    ) {
      specifiers.push(node.moduleReference.expression.text);
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return specifiers;
}

/**
 * Resolve imports using the app's actual TypeScript options, including paths.
 * Only files in the scanned app are returned; external packages are ignored.
 */
export function collectImportedFiles(files, appDir) {
  const config = readAppCompilerOptions(appDir);
  const appFiles = new Set(files.map((file) => resolve(file)));
  const imported = new Set();

  for (const file of appFiles) {
    const source = readFileSync(file, 'utf8');
    for (const specifier of collectModuleSpecifiers(source, file)) {
      const target = resolveAppImport(specifier, file, config, appFiles);
      if (target) imported.add(target);
    }
  }

  return imported;
}

function main() {
  const problems = [];

  for (const app of readdirSync(appsDir)) {
    const appDir = join(appsDir, app);
    try {
      if (!statSync(join(appDir, 'app')).isDirectory()) continue;
    } catch {
      continue;
    }

    const files = walk(appDir);
    const imported = collectImportedFiles(files, appDir);

    for (const file of files) {
      const rel = relative(appDir, file);
      if (!rel.startsWith('features' + sep)) continue;
      if (imported.has(file)) continue;

      const id = app + '/' + rel.split(sep).join('/');
      if (!IGNORED.has(id)) problems.push(id);
    }
  }

  if (problems.length > 0) {
    console.error('dead files: ' + problems.length + ' not imported by anything in their app');
    for (const problem of problems) console.error('  - ' + problem);
    process.exitCode = 1;
    return;
  }

  console.log('dead files: clean');
}

if (import.meta.main) main();
