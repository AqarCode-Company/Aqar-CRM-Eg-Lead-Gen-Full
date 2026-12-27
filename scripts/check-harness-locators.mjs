#!/usr/bin/env node
/**
 * The Next.js harness addresses a landmark by its id, never by its tag.
 *
 * `page.locator('main')` is a strict-mode locator, and Playwright resolves a strict locator once: two
 * matches are a failure thrown immediately, not a state it waits out. Two `<main>` elements in one
 * document is not a bug in the app - `app/loading.tsx` is a route-level fallback and it sits *above*
 * `(app)/layout.tsx`, so while a streamed navigation is in flight its bare `<main>` is still in the
 * document next to the shell's `<main id="crm-main">`, and the harness resolves the locator inside
 * that window.
 *
 * That is what turned run 171 (7d5c25d, #431) red:
 *
 *   Error: expect(locator).toBeVisible() failed
 *   Locator: locator('main')
 *   Error: strict mode violation: locator('main') resolved to 2 elements:
 *       1) <main>…</main>
 *       2) <main id='crm-main' tabindex='-1' class='crm-shell-scroll crm-scroll-content'>…</main>
 *
 * The same head's other 18 tests passed, the branch touched no crm-sales file, and the identical
 * commit's neighbours were green - a correct page, a red run, on a slow runner.
 *
 * So the rule is mechanical: the shell owns the landmark and gives it an id (`ShellFrame`, `mainId`,
 * default `crm-main`). Assert that. `#crm-main` is also the stronger assertion, because it says the
 * shell rendered rather than that some `<main>` somewhere is visible.
 *
 * Run: node scripts/check-harness-locators.mjs
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const HARNESS_DIR = join(ROOT, 'e2e', 'next');

/** A bare landmark locator, in any of the shapes Playwright accepts. */
const OFFENDERS = [
  { pattern: /\.locator\(\s*['"`]main['"`]\s*\)/, what: "locator('main')" },
  { pattern: /getByRole\(\s*['"`]main['"`]/, what: "getByRole('main')" },
];

/**
 * The route-level loading fallback, and the landmark it must not paint.
 *
 * `apps/<app>/app/loading.tsx` sits *above* `(app)/layout.tsx`. While a workspace route streams, its
 * markup is in the document at the same time as the shell's `<main id="crm-main">`: two landmarks in
 * one document, which a screen reader announces twice and a strict locator refuses to resolve. The
 * shell owns the landmark. The nested boundary (`(app)/loading.tsx`) was already written without
 * one; these seven files were the half that still painted it.
 */
const ROUTE_LEVEL_FALLBACK = /^apps\/[^/]+\/app\/loading\.tsx$/;
const LANDMARK_IN_FALLBACK = [/<main[\s>]/, /createElement\(\s*['"`]main['"`]/];

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'test-results' || entry.name === 'playwright-report') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.mjs')) out.push(full);
  }
  return out;
}

/**
 * The lines a locator can be written on: comment lines are skipped rather than stripped, so the
 * reported line number is the file's own. A block comment's continuation lines start with `*`.
 */
function codeLines(source) {
  return source
    .split('\n')
    .map((line, index) => ({ line, number: index + 1 }))
    .filter(({ line }) => {
      const trimmed = line.trim();
      return !(trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*'));
    });
}

const files = walk(HARNESS_DIR);

// An empty scan cannot pass: a renamed directory would otherwise report success by finding nothing.
if (files.length < 10) {
  console.error(`check-harness-locators: read only ${files.length} harness files under ${relative(ROOT, HARNESS_DIR)}.`);
  console.error('That is fewer than the harness has. Fix the path rather than the count.');
  process.exit(1);
}

const hits = [];
for (const file of files) {
  for (const { line, number } of codeLines(readFileSync(file, 'utf8'))) {
    for (const { pattern, what } of OFFENDERS) {
      if (pattern.test(line)) {
        hits.push({ file: relative(ROOT, file).split('\\').join('/'), line: number, what, text: line.trim() });
      }
    }
  }
}

// The other half of the same rule: the fallback must not paint a landmark at all.
const fallbacks = readdirSync(join(ROOT, 'apps'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => join(ROOT, 'apps', entry.name, 'app', 'loading.tsx'))
  .filter((file) => {
    try {
      statSync(file);
      return true;
    } catch {
      return false;
    }
  });

if (fallbacks.length < 7) {
  console.error(`check-harness-locators: found ${fallbacks.length} route-level loading fallbacks, expected one per app.`);
  process.exit(1);
}

const fallbackHits = [];
for (const file of fallbacks) {
  const rel = relative(ROOT, file).split('\\').join('/');
  if (!ROUTE_LEVEL_FALLBACK.test(rel)) continue;
  for (const { line, number } of codeLines(readFileSync(file, 'utf8'))) {
    if (LANDMARK_IN_FALLBACK.some((pattern) => pattern.test(line))) {
      fallbackHits.push({ file: rel, line: number, text: line.trim() });
    }
  }
}

if (fallbackHits.length > 0) {
  console.error('check-harness-locators: a route-level loading fallback paints a main landmark.');
  for (const hit of fallbackHits) console.error(`  ${hit.file}:${hit.line}\n      ${hit.text}`);
  console.error('');
  console.error('That file is above (app)/layout.tsx, so during a streamed navigation its <main> is in');
  console.error('the document next to the shell\'s <main id="crm-main">. Use a <div>: the shell owns the');
  console.error('landmark, the fallback only has to hold the space.');
  process.exit(1);
}

if (hits.length > 0) {
  console.error('check-harness-locators: the harness addresses a landmark by its tag.');
  for (const hit of hits) console.error(`  ${hit.file}:${hit.line}  ${hit.what}\n      ${hit.text}`);
  console.error('');
  console.error('The shell owns the main landmark and gives it an id (ShellFrame, mainId, default crm-main).');
  console.error("Assert that id: page.locator('#crm-main').");
  console.error('A tag locator is strict-mode: during a streamed navigation the route-level loading');
  console.error('fallback paints a second <main>, the locator resolves to two, and Playwright fails');
  console.error('without retrying. See the header of this file for the run that proved it.');
  process.exit(1);
}

console.log(
  `check-harness-locators: ${files.length} harness files address landmarks by id, ${fallbacks.length} route-level loading fallbacks paint none.`,
);
