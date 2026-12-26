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

console.log(`check-harness-locators: ${files.length} harness files address landmarks by id.`);
