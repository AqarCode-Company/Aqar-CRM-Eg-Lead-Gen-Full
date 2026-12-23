#!/usr/bin/env node
/**
 * Dead-file check for the Next apps.
 *
 * A feature file is dead only when nothing inside its own app imports it.
 * Module references are parsed with TypeScript and resolved with that app's
 * tsconfig, so side-effect imports, dynamic imports and path aliases count.
 */
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

const root = resolve(import.meta.dirname, '..');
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

function readFileIfExists(fileName) {
  try {
    return readFileSync(fileName, 'utf8');
  } catch {
    return undefined;
  }
}

function isDirectory(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function createTypeScriptHost() {
  return {
    useCaseSensitiveFileNames: process.platform !== 'win32',
    fileExists: existsSync,
    readFile: readFileIfExists,
    // Config parsing needs this only to expand include patterns. The dead-file
    // resolver derives its own source set, so no config file enumeration is needed.
    readDirectory: () => [],
    directoryExists: isDirectory,
    getDirectories: (path) => {
      try {
        return readdirSync(path, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => join(path, entry.name));
      } catch {
        return [];
      }
    },
    getCurrentDirectory: () => process.cwd(),
    realpath: (path) => {
      try {
        return realpathSync(path);
      } catch {
        return path;
      }
    },
    trace: () => {},
    onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
      throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\\n'));
    },
  };
}

function readAppCompilerOptions(appDir) {
  const configPath = join(appDir, 'tsconfig.json');
  const host = createTypeScriptHost();
  const config = ts.readConfigFile(configPath, host.readFile);
  if (config.error) {
    throw new Error(
      'Invalid TypeScript config ' + configPath + ':\\n' +
      ts.flattenDiagnosticMessageText(config.error.messageText, '\\n'),
    );
  }

  const parsed = ts.parseJsonConfigFileContent(config.config, host, appDir, {}, configPath);
  if (parsed.errors.length) {
    const messages = parsed.errors.map((diagnostic) =>
      ts.flattenDiagnosticMessageText(diagnostic.messageText, '\\n'),
    );
    throw new Error('Invalid TypeScript config ' + configPath + ':\\n' + messages.join('\\n'));
  }
  return parsed.options;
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
  const compilerOptions = readAppCompilerOptions(appDir);
  const resolutionHost = createTypeScriptHost();
  const appFiles = new Set(files.map((file) => resolve(file)));
  const imported = new Set();

  for (const file of appFiles) {
    const source = readFileSync(file, 'utf8');
    for (const specifier of collectModuleSpecifiers(source, file)) {
      const resolution = ts.resolveModuleName(specifier, file, compilerOptions, resolutionHost).resolvedModule;
      if (!resolution) continue;
      const target = resolve(resolution.resolvedFileName);
      if (appFiles.has(target)) imported.add(target);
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
