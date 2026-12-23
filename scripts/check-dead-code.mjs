#!/usr/bin/env node
/**
 * Dead-file check for the Next apps.
 *
 * A feature file is dead only when nothing inside its own app imports it.
 * Literal module references are scanned without the TypeScript compiler API:
 * comments and literal contents are stripped first, then the import and export
 * forms are matched, and aliases are resolved from the app's JSONC tsconfig.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';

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
  const source = readFileSync(fileName, 'utf8').replace(/^\uFEFF/, '');
  let json = '';
  let inString = false;
  let escaped = false;
  let lineComment = false;
  let blockComment = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];

    if (lineComment) {
      if (char === '\n') {
        lineComment = false;
        json += char;
      }
      continue;
    }
    if (blockComment) {
      if (char === '*' && next === '/') {
        blockComment = false;
        index += 1;
      } else if (char === '\n') {
        json += char;
      }
      continue;
    }
    if (inString) {
      json += char;
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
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
      while (/\s/.test(source[lookahead] ?? '')) lookahead += 1;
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
        const mapped = target.replace(/\*/g, wildcardValue);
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

const MARK = '\u0000';
const REGEX_PRECEDERS = new Set([
  '', '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '^', '~', '<', '>', '0',
]);
const REGEX_KEYWORDS = /(?:^|[^\w$])(?:return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else|yield|await)$/;

function readQuoted(source, start) {
  const quote = source[start];
  let value = '';
  let index = start + 1;

  while (index < source.length) {
    const char = source[index];
    if (char === '\\') {
      value += source[index + 1] ?? '';
      index += 2;
      continue;
    }
    if (char === quote) return { value, end: index + 1 };
    if (char === '\n') return { value, end: index };
    value += char;
    index += 1;
  }

  return { value, end: index };
}

function skipBraces(source, start) {
  let index = start;
  let depth = 1;

  while (index < source.length && depth > 0) {
    const char = source[index];
    if (char === '\\') {
      index += 2;
      continue;
    }
    if (char === '"' || char === "'") {
      const quoted = readQuoted(source, index);
      index = quoted.end > index ? quoted.end : index + 1;
      continue;
    }
    if (char === '`') {
      const template = readTemplate(source, index);
      index = template.end > index ? template.end : index + 1;
      continue;
    }
    if (char === '{') depth += 1;
    else if (char === '}') depth -= 1;
    index += 1;
  }

  return index;
}

function readTemplate(source, start) {
  let value = '';
  let index = start + 1;
  let substituted = false;

  while (index < source.length) {
    const char = source[index];
    if (char === '\\') {
      value += source[index + 1] ?? '';
      index += 2;
      continue;
    }
    if (char === '$' && source[index + 1] === '{') {
      substituted = true;
      index = skipBraces(source, index + 2);
      continue;
    }
    if (char === '`') return { value: substituted ? null : value, end: index + 1 };
    value += char;
    index += 1;
  }

  return { value: null, end: index };
}

function startsRegex(code, previous) {
  if (REGEX_PRECEDERS.has(previous)) return true;
  if (/[\w$]/.test(previous)) return REGEX_KEYWORDS.test(code);
  return false;
}

function skipRegex(source, start) {
  let index = start + 1;
  let inClass = false;

  while (index < source.length) {
    const char = source[index];
    if (char === '\\') {
      index += 2;
      continue;
    }
    if (char === '\n') return index;
    if (char === '[') inClass = true;
    else if (char === ']') inClass = false;
    else if (char === '/' && !inClass) {
      index += 1;
      while (/[a-z]/i.test(source[index] ?? '')) index += 1;
      return index;
    }
    index += 1;
  }

  return index;
}

/**
 * Blank out comments and literal contents so a module specifier can only be found in
 * code. Each string, template and regex literal becomes a marker holding its index;
 * a marker whose literal is null (a template with substitutions) is never a specifier.
 */
function stripCommentsAndLiterals(source) {
  const literals = [];
  let code = '';
  let index = 0;
  let previous = '';

  const emit = (value) => {
    code += MARK + literals.length + MARK;
    literals.push(value);
    previous = MARK;
  };

  while (index < source.length) {
    const char = source[index];
    const next = source[index + 1];

    if (char === '/' && next === '/') {
      while (index < source.length && source[index] !== '\n') index += 1;
      continue;
    }
    if (char === '/' && next === '*') {
      index += 2;
      while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) {
        if (source[index] === '\n') code += '\n';
        index += 1;
      }
      index += 2;
      continue;
    }
    if (char === '"' || char === "'") {
      const quoted = readQuoted(source, index);
      emit(quoted.value);
      index = quoted.end > index ? quoted.end : index + 1;
      continue;
    }
    if (char === '`') {
      const template = readTemplate(source, index);
      emit(template.value);
      index = template.end > index ? template.end : index + 1;
      continue;
    }
    if (char === '/' && startsRegex(code, previous)) {
      const end = skipRegex(source, index);
      if (end > index + 1) {
        code += '0';
        previous = '0';
        index = end;
        continue;
      }
    }

    code += char;
    if (!/\s/.test(char)) previous = char;
    index += 1;
  }

  return { code, literals };
}

/**
 * Collect statically resolvable module references from a TypeScript source file.
 *
 * This is a lexical scan rather than an AST walk: the installed TypeScript is the
 * native 7.x port, which exposes no createSourceFile or node predicates. Comments and
 * literal contents are stripped first, so only code text can match, and the specifier
 * always comes from a literal that was actually recorded.
 */
export function collectModuleSpecifiers(source) {
  const { code, literals } = stripCommentsAndLiterals(source);
  const found = [];

  const collect = (pattern) => {
    for (const match of code.matchAll(pattern)) {
      const value = literals[Number(match[1])];
      if (typeof value === 'string') found.push({ index: match.index, value });
    }
  };

  // import ... from 'x' and export ... from 'x', including `import type`.
  collect(/(?<![\w$.])(?:import|export)\b[^;]*?\bfrom\s*\u0000(\d+)\u0000/g);
  // Side-effect import: import 'x'
  collect(/(?<![\w$.])import\s*\u0000(\d+)\u0000/g);
  // import('x'), require('x'), and `import x = require('x')`
  collect(/(?<![\w$.])(?:import|require)\s*\(\s*\u0000(\d+)\u0000\s*\)/g);

  found.sort((left, right) => left.index - right.index);
  return found.map((entry) => entry.value);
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
    for (const specifier of collectModuleSpecifiers(source)) {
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
