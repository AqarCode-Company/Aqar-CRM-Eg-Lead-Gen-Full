import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Nothing reachable from `api/` may import a JSON file.
 *
 * The functions are built as ESM and run on a Node that wants an import attribute on a JSON
 * import. A JSON module reached from a function throws `ERR_IMPORT_ATTRIBUTE_MISSING` while the
 * module graph loads, before a handler runs a line, so every route answers 500 - `/api/health`
 * included, which makes it look like the whole product is down rather than one import.
 *
 * It has happened twice. On 17 December the API reached a module whose first line imports the delivery
 * kit's JSON, and commit 9bfad61d moved the two values it needed out of that module. On 24 December
 * #389 imported `KIT` from the same module again and took production down. Nothing failed a build
 * either time, because no test looked at the shape of the graph the functions are built from.
 *
 * So this file reads the imports rather than running the code: it walks every module under `api/`,
 * follows relative imports, and fails naming the importer and the JSON file. A JSON
 * import added to a module the API reaches fails here, in a pull request, instead of in production.
 *
 * What it does not cover: a bare package specifier that itself reaches JSON, and `require` inside a
 * string built at runtime. Neither is how this has broken.
 */

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../..');
const apiRoot = join(repoRoot, 'api');

/** Every specifier a file asks for: `from '...'`, a side-effect import, or a dynamic import. */
function specifiersIn(file: string): string[] {
  const source = readFileSync(file, 'utf8');
  const found: string[] = [];
  const pattern = /(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g;
  for (const match of source.matchAll(pattern)) found.push(match[1]);
  return found;
}

/** The file a relative specifier points at, or null for a package specifier that is not ours. */
function resolveSpecifier(fromFile: string, specifier: string): string | null {
  if (!specifier.startsWith('.')) return null;
  const base = resolve(dirname(fromFile), specifier);
  const candidates = [
    base,
    // The API writes `.js` specifiers for TypeScript files, which is what the build consumes.
    base.replace(/\.js$/, '.ts'),
    base.replace(/\.js$/, '.tsx'),
    `${base}.ts`,
    `${base}.tsx`,
    join(base, 'index.ts'),
  ];
  for (const candidate of candidates) {
    try {
      if (statSync(candidate).isFile()) return candidate;
    } catch {
      // Not this one; keep looking.
    }
  }
  return null;
}

function modulesUnder(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      files.push(...modulesUnder(path));
      continue;
    }
    // Tests are not part of the built function, so a test may import the kit directly.
    if (entry.endsWith('.ts') && !entry.endsWith('.test.ts') && !entry.endsWith('.d.ts')) files.push(path);
  }
  return files;
}

type JsonReach = { importer: string; json: string; chain: string[] };

function jsonReachableFrom(entry: string): JsonReach[] {
  const reaches: JsonReach[] = [];
  const seen = new Set<string>();
  const queue: { file: string; chain: string[] }[] = [{ file: entry, chain: [] }];
  while (queue.length) {
    const { file, chain } = queue.shift()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (file.endsWith('.json')) {
      reaches.push({ importer: chain[chain.length - 1] ?? entry, json: file, chain: [...chain, file] });
      continue;
    }
    for (const specifier of specifiersIn(file)) {
      const target = resolveSpecifier(file, specifier);
      if (!target) continue;
      if (target.endsWith('.json')) {
        reaches.push({ importer: file, json: target, chain: [...chain, file, target] });
        continue;
      }
      if (!seen.has(target)) queue.push({ file: target, chain: [...chain, file] });
    }
  }
  return reaches;
}

const show = (path: string) => relative(repoRoot, path).split('\\').join('/');

describe('the module graph the API functions are built from', () => {
  const entries = modulesUnder(apiRoot);

  it('has modules to walk', () => {
    // Without this, a broken walk would report a clean graph and the next break would ship.
    expect(entries.length).toBeGreaterThan(70);
  });

  it('reaches no JSON file, which is what killed every function on 17 and 24 December', () => {
    const reaches: JsonReach[] = [];
    for (const entry of entries) reaches.push(...jsonReachableFrom(entry));

    const report = reaches
      .map((reach) => `${show(reach.importer)} imports ${show(reach.json)}\n    ${reach.chain.map(show).join(' -> ')}`)
      .join('\n');

    expect(report, `A JSON module reachable from api/ throws ERR_IMPORT_ATTRIBUTE_MISSING at load and takes every route down.\n${report}`).toBe('');
    // The walk re-reads and stat-resolves every api/ module for each entry; under load that is
    // more than the default 5s, so the whole-graph check gets an explicit budget.
  }, 60_000);

  it('reaches the workspace packages by path, not by package name', () => {
    // `@aqar/*` exports its TypeScript sources, and the function build compiles the files the graph
    // reaches by path. A bare package specifier is left for Node to resolve at runtime, against a
    // `.ts` file that is not in the deployment: ERR_MODULE_NOT_FOUND while the graph loads, before a
    // handler runs a line, so every route answers 500 - `/api/health` included. It took production
    // down on 30 and 31 December 2026: `@aqar/contracts/opportunity-stage` and
    // `@aqar/contracts/business-profile` first, then `@aqar/contracts/hospitality-systems` and
    // `@aqar/contracts/hospitality-blueprints` on the next deploy.
    const offenders: string[] = [];
    for (const entry of entries) {
      for (const specifier of specifiersIn(entry)) {
        if (specifier.startsWith('@aqar/')) offenders.push(`${show(entry)} imports ${specifier}`);
      }
    }

    expect(offenders.join('\n')).toBe('');
  });
});
