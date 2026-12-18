#!/usr/bin/env node
/**
 * The style layer guard.
 *
 * The app has one style layer: `src/styles/tokens.css` holds every literal value, and
 * `src/styles/primitives.css` builds every layout from those names. A screen composes
 * the primitives from `components/ui` and writes no styling of its own.
 *
 * This script is what keeps that true. It runs before the production build, so a page
 * that hand-rolls a colour, a length, an inline style, a grid or a raw control fails
 * the build instead of reaching the owner as one more thing to fix later.
 *
 * Two kinds of check:
 *   - hard rules: a literal value anywhere outside the token file, an inline style, a
 *     raw form control or table, a raw column grid in a feature screen. These fail
 *     immediately, and the fix is to use a token or a primitive.
 *   - the ratchet: raw spacing utilities (p-4, gap-3, space-y-2 ...) still written in
 *     screens. The count per file is recorded in `scripts/style-layer-baseline.json`
 *     and may only go down. A file that adds one, or a new file that starts with any,
 *     fails. This is how the remaining debt stays visible and can never grow.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(HERE, '..');
export const BASELINE_PATH = join(HERE, 'style-layer-baseline.json');

/** The one file allowed to hold a literal colour, length, radius or duration. */
export const TOKEN_FILE = 'src/styles/tokens.css';
/** Element defaults and print: allowed to read tokens, not to invent values. */
const BASE_CSS = 'src/styles/base.css';
/** The primitives: built from tokens only, and the only place a layout class lives. */
const PRIMITIVES_CSS = 'src/styles/primitives.css';
/** Where the shared controls and the page kit live; they own the class strings. */
const UI_DIR = 'src/components/ui/';

const LENGTH = /\b\d+(?:\.\d+)?(?:px|rem|em|ch|vh|vw|vmin|vmax|pt|mm|cm|in|ex|q)\b/gi;
const TIME = /\b\d+(?:\.\d+)?m?s\b/g;
const HEX = /#[0-9a-f]{3,8}\b/gi;
const COLOUR_FN = /\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/gi;
const VAR_REF = /\b(?:var|env|attr)\(/i;
const SPACING_UTIL =
  /(?:^|[\s"'`])(?:-)?(?:p|px|py|ps|pe|pt|pb|pl|pr|m|mx|my|ms|me|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y|inset|top|bottom|start|end)-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])(?=[\s"'`}]|$)/g;

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const toPosix = (p) => p.split('\\').join('/');

/** The files whose inline style is runtime geometry rather than styling. */
const ALLOW_INLINE_STYLE = new Set(['src/components/ui/Tooltip.tsx']);

/** Every style={{ ... }} block, brace-aware so a nested object does not end it early. */
function styleBlocks(source) {
  const blocks = [];
  const marker = 'style={{';
  let index = source.indexOf(marker);
  while (index !== -1) {
    let depth = 0;
    let i = index + marker.length - 1;
    const start = i;
    for (; i < source.length; i += 1) {
      const ch = source[i];
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    blocks.push({ at: index, text: source.slice(start + 1, i) });
    index = source.indexOf(marker, i);
  }
  return blocks;
}


/** Every source file the guard reads, relative to the repo root. */
export function sourceFiles(root = REPO_ROOT) {
  return walk(join(root, 'src'))
    .filter((file) => /\.(?:tsx?|css)$/.test(file))
    .filter((file) => !/\.test\.tsx?$/.test(file))
    .map((file) => toPosix(relative(root, file)))
    .sort();
}

/** True when an arbitrary Tailwind value is a token reference rather than a value. */
function isTokenReference(inner) {
  return VAR_REF.test(inner) || /color-mix\(/i.test(inner);
}

function lineOf(source, index) {
  return source.slice(0, index).split('\n').length;
}

/**
 * The hard rules for one file. Returns the problems it found, each with a line and a
 * sentence saying what to use instead.
 */
export function lintFile(relPath, source) {
  const problems = [];
  const push = (index, rule, message) => problems.push({ file: relPath, line: lineOf(source, index), rule, message });
  const isCss = relPath.endsWith('.css');
  const isUi = relPath.startsWith(UI_DIR);
  const isFeature = relPath.startsWith('src/features/');

  if (relPath === TOKEN_FILE) return problems;

  if (isCss) {
    // Every declaration value in a stylesheet must read a token. At-rule preludes are
    // skipped: a media query condition is a breakpoint, not a design value.
    const lines = source.split('\n');
    lines.forEach((line, i) => {
      const text = line.trim();
      if (!text || text.startsWith('/*') || text.startsWith('*') || text.startsWith('@') || text.startsWith('//')) return;
      const value = text.replace(/\/\*.*?\*\//g, '');
      if (value.startsWith('--') || value.startsWith('}')) return;
      if (VAR_REF.test(value) && !/[:\s](?:\d|#)/.test(value.replace(/\b(?:var|env)\([^)]*\)/g, ''))) return;
      const stripped = value.replace(/\b(?:var|env)\([^)]*\)/g, '');
      if (LENGTH.test(stripped) || HEX.test(stripped) || TIME.test(stripped) || COLOUR_FN.test(stripped)) {
        problems.push({
          file: relPath,
          line: i + 1,
          rule: 'raw-css-value',
          message: `${text.trim()} — every value comes from tokens.css; add a token there and read it here.`,
        });
      }
      LENGTH.lastIndex = 0;
      HEX.lastIndex = 0;
      TIME.lastIndex = 0;
      COLOUR_FN.lastIndex = 0;
    });
  // 0. The scrollbar. Chromium drops ::-webkit-scrollbar the moment the standard
  //    properties are set on the same element, and then draws the platform bar with its
  //    arrow buttons. So scrollbar-width and scrollbar-color may appear only inside the
  //    @supports block that targets engines without ::-webkit-scrollbar.
  if (relPath.endsWith('.css')) {
    const supportsAt = source.indexOf('@supports not selector(::-webkit-scrollbar)');
    let supportsEnd = source.length;
    if (supportsAt !== -1) {
      let depth = 0;
      for (let i = source.indexOf('{', supportsAt); i < source.length; i += 1) {
        if (source[i] === '{') depth += 1;
        else if (source[i] === '}') {
          depth -= 1;
          if (depth === 0) {
            supportsEnd = i;
            break;
          }
        }
      }
    }
    for (const match of source.matchAll(/scrollbar-(?:width|color)\s*:/g)) {
      const inside = supportsAt !== -1 && match.index > supportsAt && match.index < supportsEnd;
      if (!inside) {
        push(
          match.index,
          'native-scrollbar',
          'scrollbar-width/scrollbar-color outside the @supports guard. On Chromium that drops the styled bar and brings back the platform one with its arrow buttons.',
        );
      }
    }
  }

    return problems;
  }

  // --- TypeScript and TSX -----------------------------------------------------

  // 1. A literal inside an arbitrary Tailwind value: w-[167px], text-[13px], bg-[#fff].
  for (const match of source.matchAll(/[\w-]+-\[[^\]\n]+\]/g)) {
    const inner = match[0].slice(match[0].indexOf('[') + 1, -1);
    if (isTokenReference(inner)) continue;
    if (!LENGTH.test(inner) && !HEX.test(inner) && !/^\d+(?:\.\d+)?%?$/.test(inner)) {
      LENGTH.lastIndex = 0;
      HEX.lastIndex = 0;
      continue;
    }
    LENGTH.lastIndex = 0;
    HEX.lastIndex = 0;
    push(
      match.index,
      'raw-arbitrary-value',
      `[${inner}] is a hand-picked value. Use a token (var(--…)) or a primitive.`,
    );
  }

  // 2. A colour written as a literal anywhere in the source.
  for (const match of source.matchAll(HEX)) {
    push(match.index, 'raw-colour', `${match[0]} is a literal colour. Use a token or a tone on Alert/Stat/Meter.`);
  }
  HEX.lastIndex = 0;

  // 3. An inline style. Only a custom property may be set inline, because that is how a
  //    primitive receives a measured value (Meter does exactly this). The exception is a
  //    floating element whose position is measured at runtime: geometry, not style.
  if (!ALLOW_INLINE_STYLE.has(relPath)) {
    for (const body of styleBlocks(source)) {
      const keys = [...body.text.matchAll(/(?:^|,)\s*['"]?([A-Za-z-]+)['"]?\s*:/g)].map((m) => m[1]);
      const bad = keys.filter((key) => !key.startsWith('--'));
      if (bad.length > 0) {
        push(
          body.at,
          'inline-style',
          `inline style sets ${bad.join(', ')}. Layout belongs to a primitive; only --custom-properties may be passed inline.`,
        );
      }
    }
  }

  // 4. A raw control or table outside the primitives: the platform's own look, keyboard
  //    and picker come with it.
  if (!isUi) {
    for (const match of source.matchAll(/<(input|select|textarea|form|table)\b/g)) {
      push(
        match.index,
        'raw-element',
        `<${match[1]}> outside components/ui. Use the primitive (Input, Select, Textarea, Form, DataTable).`,
      );
    }
  }

  // 5. A raw column grid in a screen: the shared tracks own the collapse and the gap.
  if (isFeature) {
    for (const match of source.matchAll(/\b(?:[a-z0-9]+:)?grid-cols-[^\s"'`]+/g)) {
      push(
        match.index,
        'raw-grid',
        `${match[0]} declares its own tracks. Use <Grid columns={n}> so the screen collapses like the rest.`,
      );
    }
  }

  return problems;
}

/** How many raw spacing utilities a file still writes. The ratchet counts these. */
export function rawSpacingCount(source) {
  let count = 0;
  for (const match of source.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
    const text = match[1] ?? match[2] ?? '';
    for (const util of text.matchAll(SPACING_UTIL)) {
      // A token reference is not a raw value: gap-[var(--space-2)] reads the scale.
      if (util[0].includes('var(')) continue;
      count += 1;
    }
  }
  return count;
}

export function loadBaseline(path = BASELINE_PATH) {
  if (!existsSync(path)) return {};
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** Every problem in the repo, plus the ratchet result. */
export function checkRepo(root = REPO_ROOT, baseline = loadBaseline(join(root, 'scripts', 'style-layer-baseline.json'))) {
  const problems = [];
  const ratchet = [];

  for (const relPath of sourceFiles(root)) {
    const source = readFileSync(join(root, relPath), 'utf8');
    problems.push(...lintFile(relPath, source));

    // The ratchet covers the screens. components/ui and layout own the class strings;
    // a screen is what must not grow its own padding and gaps.
    if (!relPath.startsWith('src/features/')) continue;
    const count = rawSpacingCount(source);
    const allowed = baseline[relPath] ?? 0;
    if (count > allowed) {
      ratchet.push({
        file: relPath,
        count,
        allowed,
        message:
          allowed === 0
            ? `${count} raw spacing utilities in a file that had none. Compose the page kit (Panel, Grid, Stack, Toolbar) instead of writing padding and gaps.`
            : `${count} raw spacing utilities, up from ${allowed}. The count may only go down: move this screen onto the page kit.`,
      });
    }
  }

  return { problems, ratchet };
}

export function formatReport({ problems, ratchet }) {
  const lines = [];
  if (problems.length > 0) {
    lines.push('');
    lines.push(`The style layer was bypassed in ${problems.length} place${problems.length === 1 ? '' : 's'}:`);
    lines.push('');
    for (const problem of problems) {
      lines.push(`  ${problem.file}:${problem.line}  [${problem.rule}]`);
      lines.push(`      ${problem.message}`);
    }
  }
  if (ratchet.length > 0) {
    lines.push('');
    lines.push(`Hand-rolled spacing grew in ${ratchet.length} file${ratchet.length === 1 ? '' : 's'}:`);
    lines.push('');
    for (const entry of ratchet) {
      lines.push(`  ${entry.file}  ${entry.message}`);
    }
  }
  if (lines.length > 0) {
    lines.push('');
    lines.push('Every screen is built from src/styles/tokens.css, src/styles/primitives.css and');
    lines.push('the page kit in src/components/ui. If something is missing there, add it there —');
    lines.push('not in the screen. That is the point of the layer: one place to change, and a new');
    lines.push('screen that looks like the rest without anyone styling it.');
    lines.push('');
  }
  return lines.join('\n');
}

function writeBaseline() {
  const counts = {};
  for (const relPath of sourceFiles()) {
    if (!relPath.startsWith('src/features/') || relPath.endsWith('.css')) continue;
    const count = rawSpacingCount(readFileSync(join(REPO_ROOT, relPath), 'utf8'));
    if (count > 0) counts[relPath] = count;
  }
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(BASELINE_PATH, JSON.stringify(sorted, null, 2) + '\n');
  process.stdout.write(`style layer: recorded ${Object.keys(sorted).length} screens\n`);
}

function main() {
  if (process.argv.includes('--write-baseline')) {
    writeBaseline();
    return;
  }
  const { problems, ratchet } = checkRepo();
  if (problems.length > 0 || ratchet.length > 0) {
    process.stderr.write(formatReport({ problems, ratchet }));
    process.exit(1);
  }
  process.stdout.write('style layer: clean\n');
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  main();
}
