#!/usr/bin/env node
/**
 * The style layer guard.
 *
 * The app has one style layer: `packages/design-tokens/tokens.css` holds every literal value, and
 * `packages/ui/src/styles/primitives.css` builds every layout from those names. A screen composes
 * the primitives from `components/ui` and writes no styling of its own.
 *
 * This script is what keeps that true. It runs before the production build, so a page
 * that hand-rolls a colour, a length, an inline style, a grid or a raw control fails
 * the build instead of reaching the owner as one more thing to fix later.
 *
 * It reads the same code the app ships: `src/`, `packages/ui/src`, and every app under
 * `apps/` (each app's `app/` and `features/`), read from disk so an eighth app is covered the
 * day it lands. A scope that matches no file fails the run by name, because a guard that
 * matches nothing is green and protects nothing.
 *
 * Two kinds of check:
 *   - hard rules: a literal value anywhere outside the token file, an inline style, a
 *     raw form control or table, a raw column grid in a feature screen. These fail
 *     immediately, and the fix is to use a token or a primitive.
 *   - the ratchet: raw spacing utilities (p-4, gap-3, space-y-2 ...) still written in
 *     screens. The count per file is recorded in `scripts/style-layer-baseline.json`
 *     and may only go down. A file that adds one, or a new file that starts with any,
 *     fails. This is how the remaining debt stays visible and can never grow.
 *
 *   - type: the same rule, applied to the type. A family, a size, a weight, a leading,
 *     a tracking or a figure set written where it is used is a second scale, and two
 *     scales are how Arabic and English drifted apart. Type is read from tokens.css
 *     (which sets a different scale per script) and the guard refuses the rest: a raw
 *     font stack, an off-scale size or weight, a fixed rem leading, a hand-picked
 *     arbitrary type value, a type declaration in a stylesheet that does not read a
 *     token, a font file the token file declares but does not ship, a font fetched from
 *     a CDN, and a date or a figure formatted in a locale that does not pin Latin digits.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(HERE, '..');
export const BASELINE_PATH = join(HERE, 'style-layer-baseline.json');

/** The one file allowed to hold a literal colour, length, radius or duration. */
export const TOKEN_FILE = 'packages/design-tokens/tokens.css';
/** Element defaults and print: allowed to read tokens, not to invent values. */
const BASE_CSS = 'packages/ui/src/styles/base.css';
/** The primitives: built from tokens only, and the only place a layout class lives. */
const PRIMITIVES_CSS = 'packages/ui/src/styles/primitives.css';
/** Where the shared controls and the page kit live; they own the class strings. */
const UI_DIR = 'src/components/ui/';
/** Shared UI code that follows the same rules as components/ui. */
const UI_PACKAGE_DIR = 'packages/ui/src/';

const LENGTH = /\b\d+(?:\.\d+)?(?:px|rem|em|ch|vh|vw|vmin|vmax|pt|mm|cm|in|ex|q)\b/gi;
const TIME = /\b\d+(?:\.\d+)?m?s\b/g;
const HEX = /#[0-9a-f]{3,8}\b/gi;
const COLOUR_FN = /\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/gi;
const VAR_REF = /\b(?:var|env|attr)\(/i;
const SPACING_UTIL =
  /(?:^|[\s"'`])(?:-)?(?:p|px|py|ps|pe|pt|pb|pl|pr|m|mx|my|ms|me|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y|inset|top|bottom|start|end)-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])(?=[\s"'`}]|$)/g;

/**
 * Type is chosen from the scale in tokens.css, never written where it is used.
 *
 * `text-[13px]` and `leading-4` look harmless and are how a second scale starts: the
 * first is a size nobody decided, the second is a fixed rem line-height that is right
 * for one script and cramped for the other. The three lists below are the only values a
 * screen may name, and every one of them is a token read in tokens.css.
 */
const TYPE_SIZES = new Set(['3xs', '2xs', 'xs', 'sm', 'base', 'lg', 'xl', '2xl']);
const TYPE_LEADINGS = new Set(['none', 'tight', 'snug', 'normal', 'relaxed', 'loose']);
const TYPE_WEIGHTS = new Set(['normal', 'medium', 'semibold', 'bold']);

/** A declaration that sets type: its value has to be a token, in any stylesheet but the token file. */
/** A type declaration, found anywhere in a sheet rather than only at the start of a line. */
const TYPE_DECL_G =
  /(?:^|[;{])\s*(font-family|font-size|font-weight|font-stretch|line-height|letter-spacing|font-variant-numeric|font-feature-settings|font-variation-settings|font-display)\s*:\s*([^;{}]+)/g;

/**
 * The token scale, written as utilities instead of as values.
 *
 * tokens.css sets the spacing scale to 4..32 in steps 1,2,3,4,6,8 and says why: Tailwind's
 * `1,2,3,4,6,8` are the same numbers, so `gap-3` and `var(--space-3)` are one decision written two
 * ways. A step outside that list has no token behind it, which is the second scale this guard
 * exists to refuse. Radius and colour are stricter: every radius is `--radius`, `--radius-card` or
 * `--radius-input`, every colour is a token, and a Tailwind palette class is a colour nobody chose.
 */
const SPACING_UTIL_STEP = /^(?:-)?(?:p|px|py|ps|pe|pt|pb|pl|pr|m|mx|my|ms|me|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y)-(.+)$/;
const SPACING_TOKENS = new Set(['0', '1', '2', '3', '4', '6', '8', 'px']);
const RADIUS_UTIL = /^rounded(?:-(?:sm|md|lg|xl|2xl|3xl|t|b|s|e|ts|te|bs|be|tl|tr|bl|br|ss|se|es|ee)(?:-(?:sm|md|lg|xl|2xl|3xl))?)?$/;
const BORDER_WIDTH_UTIL = /^border(?:-[trblxyse])?-(?:0|2|4|8)$/;
const PALETTE_UTIL =
  /^(?:bg|text|border|ring|from|to|via|fill|stroke|divide|outline|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white)(?:-\d{2,3})?$/;
/** A shell region, which the shell owns and a screen only consumes. */
const SHELL_REGION = /\bcrm-shell-(?:header|sidebar|content|scroll|footer|scrim)\b|<(?:header|nav|footer)\b|role="navigation"/g;
/** The files allowed to paint a shell region: the printed proposal, which prints its own paper. */
const SHELL_REGION_ALLOWED = new Set(['src/features/websites/ProposalSheet.tsx']);

/** The two classes that pull in a font stack nobody chose. */
const RAW_FAMILY = /^font-(sans|serif)$/;
const RAW_WEIGHT = /^font-(thin|extralight|light|extrabold|black)$/;
const OFF_SCALE_SIZE = /^text-(?:[4-9]xs|[3-9]xl)$/;
const NUMERIC_LEADING = /^leading-(?:\d+(?:\.\d+)?)$/;

/** Every className string in a file, with the offset it starts at. */
function classStrings(source) {
  const blocks = [];
  for (const match of source.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\}|\{'([^']*)'\})/g)) {
    blocks.push({ at: match.index, text: match[1] ?? match[2] ?? match[3] ?? '' });
  }
  return blocks;
}

/**
 * A number rendered in a locale that does not force Latin digits.
 *
 * The app formats its dates and figures as Latin digits in both languages (see
 * src/lib/formatting.ts). `ar-EG` alone asks ICU for Arabic-Indic digits, which is how
 * a table ends up with two digit sets on one screen, and a bare `toLocaleString()` takes
 * the browser's own locale and does the same thing on an Egyptian machine.
 */
function numeralProblems(relPath, source) {
  const problems = [];
  const seen = new Set();
  const push = (line, message) => {
    if (seen.has(line)) return;
    seen.add(line);
    problems.push({ file: relPath, line, rule: 'locale-digits', message });
  };
  source.split('\n').forEach((text, i) => {
    if (!/\bIntl\.|toLocale/.test(text) || /-u-nu-latn/.test(text)) return;
    // A Collator compares text; it never renders a digit.
    if (/Intl\.Collator/.test(text)) return;
    for (const match of text.matchAll(/(['"])(ar(?:-[A-Za-z]{2,4})?)\1/g)) {
      // `locale === 'ar'` chooses a locale; it does not render one.
      if (/[=!]==?\s*$/.test(text.slice(0, match.index))) continue;
      push(
        i + 1,
        `'${match[2]}' does not pin the numbering system, so ICU renders Arabic-Indic digits here. Use '${match[2]}-u-nu-latn' (or a helper in src/lib/formatting.ts).`,
      );
    }
  });
  for (const match of source.matchAll(/\.toLocale(?:String|DateString|TimeString)\(\s*\)/g)) {
    push(
      lineOf(source, match.index),
      'toLocale*() with no locale takes the browser\'s, which renders Arabic-Indic digits on an Egyptian machine. Name the locale with -u-nu-latn.',
    );
  }
  return problems;
}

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
const ALLOW_INLINE_STYLE = new Set(['packages/ui/src/Tooltip.tsx']);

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


/**
 * The faces themselves: every file the token file declares has to be in public/fonts,
 * and nothing may pull a font from a CDN. A missing file is a silent fallback to the
 * system font, which is the one failure that looks like a design choice.
 */
export function checkFonts(root = REPO_ROOT) {
  const problems = [];
  const tokens = readFileSync(join(root, TOKEN_FILE), 'utf8');
  for (const match of tokens.matchAll(/url\('([^']+)'\)/g)) {
    const rel = match[1].replace(/^\//, '');
    if (existsSync(join(root, 'public', rel))) continue;
    problems.push({
      file: TOKEN_FILE,
      line: lineOf(tokens, match.index),
      rule: 'missing-font',
      message: `${match[1]} is declared here but is not in public/. A missing file falls back to the system face without saying so.`,
    });
  }
  // Each Next.js app serves its own public/ directory, so the root copy is not what a browser
  // fetches when it asks an app for /fonts/...: an app without its own copy answers 404 and falls
  // back to the system face without saying so. Every app has to carry every declared face.
  for (const app of appDirs(root)) {
    for (const match of tokens.matchAll(/url\('([^']+)'\)/g)) {
      const rel = match[1].replace(/^\//, '');
      if (existsSync(join(root, 'apps', app, 'public', rel))) continue;
      problems.push({
        file: `apps/${app}/public/${rel}`,
        line: 0,
        rule: 'missing-app-font',
        message: `${match[1]} is declared in ${TOKEN_FILE} but apps/${app} does not serve it. A Next.js app answers /fonts from its own public/, so this one 404s and the face silently falls back.`,
      });
    }
  }
  const htmlPath = join(root, 'index.html');
  if (existsSync(htmlPath)) {
    const html = readFileSync(htmlPath, 'utf8');
    for (const match of html.matchAll(/fonts\.(?:googleapis|gstatic)\.com/g)) {
      problems.push({
        file: 'index.html',
        line: lineOf(html, match.index),
        rule: 'font-cdn',
        message: 'The faces are self-hosted in public/fonts and declared in tokens.css. A font CDN puts a third party on the critical path and a second copy of the face in the page.',
      });
    }
  }
  return problems;
}

/** Every app directory under apps/, read from disk so a new app needs no edit here. */
export function appDirs(root = REPO_ROOT) {
  const dir = join(root, 'apps');
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/**
 * Every scope the guard reads, named so an empty one can say which path moved. The screens
 * used to live in `src/` alone; the journeys are in `apps/<app>/app` and `apps/<app>/features`
 * now, and a scope that silently matched nothing would keep this gate green over an empty set.
 */
export function scopes(root = REPO_ROOT) {
  return {
    'the legacy app under src/': [join(root, 'src')],
    'the shared UI package': [join(root, 'packages', 'ui', 'src')],
    'the extracted apps under apps/': appDirs(root).flatMap((app) =>
      ['app', 'features'].map((sub) => join(root, 'apps', app, sub)),
    ),
  };
}

/** Every source file the guard reads, relative to the repo root. */
export function sourceFiles(root = REPO_ROOT) {
  // The shared UI package keeps class strings too, so the same rules have to read it.
  const roots = Object.values(scopes(root)).flat();
  return roots
    .flatMap((dir) => walk(dir))
    .filter((file) => /\.(?:tsx?|css)$/.test(file))
    .filter((file) => !/\.test\.tsx?$/.test(file))
    .map((file) => toPosix(relative(root, file)))
    .sort();
}

/** The screens the spacing ratchet covers: the legacy app's features and each app's own. */
export function isRatcheted(relPath) {
  return relPath.startsWith('src/features/') || /^apps\/[^/]+\/(?:app|features)\//.test(relPath);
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
  const isUi = relPath.startsWith(UI_DIR) || relPath.startsWith(UI_PACKAGE_DIR);
  const isFeature = relPath.startsWith('src/features/');
  // A screen or a shared control is where new type gets written, so the numeric-leading
  // rule covers those. The shell's own class strings move with PR #92, and its one
  // leading-4 is remapped onto the scale in base.css in the meantime.
  const isScreenOrControl = isFeature || isUi;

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

      // 0b. Type declarations read tokens. A family, a size, a weight, a leading, a
      //     tracking or a figure set written here is a second scale, and a second scale
      //     is how the two languages drifted apart in the first place. Scanned over the
      //     whole sheet rather than per line, so a declaration written on the same line as
      //     its selector is held to the same rule.
    });
    const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
    for (const decl of withoutComments.matchAll(TYPE_DECL_G)) {
      const value = decl[2].trim();
      const keyword = /^(?:inherit|initial|unset|revert|revert-layer|normal|none|auto|0)$/.test(value);
      if (keyword || VAR_REF.test(value)) continue;
      problems.push({
        file: relPath,
        line: lineOf(source, decl.index),
        rule: 'raw-type',
        message: `${decl[1]}: ${value} — a type value comes from tokens.css (var(--font-arabic), var(--text-sm), var(--leading-snug), var(--font-weight-semibold), var(--tracking-caps)). Add the token there if it is missing.`,
      });
    }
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

  // 6. Type is read from the scale. A class that carries its own number is a size or a
  //    line-height nobody decided, and a family class is a stack that skips the tokens.
  for (const block of classStrings(source)) {
    for (const raw of block.text.split(/\s+/)) {
      const token = raw.replace(/^[a-z0-9@:-]+:/g, '').replace(/^!/, '');
      if (!token) continue;
      if (RAW_FAMILY.test(token)) {
        push(block.at, 'raw-font-family', `${token} picks a font stack outside the tokens. The family comes from html[lang] in base.css (--font-arabic, --font-latin); a code run uses font-mono-tech.`);
      } else if (RAW_WEIGHT.test(token)) {
        push(block.at, 'off-scale-weight', `${token} is a weight the app does not ship in either script. Use font-normal, font-medium, font-semibold or font-bold.`);
      } else if (OFF_SCALE_SIZE.test(token)) {
        push(block.at, 'off-scale-size', `${token} is not a step of the scale. The steps are 3xs, 2xs, xs, sm, base, lg, xl, 2xl, and each one is set per script in tokens.css.`);
      } else if (NUMERIC_LEADING.test(token) && isScreenOrControl) {
        push(block.at, 'raw-leading', `${token} is a fixed rem line-height, so it is right for one script and cramped for the other. Use leading-tight, leading-snug, leading-normal, leading-relaxed or leading-loose.`);
      } else if (/^(?:leading|tracking|font)-\[/.test(token)) {
        const inner = token.slice(token.indexOf('[') + 1, -1);
        if (!isTokenReference(inner)) {
          push(block.at, 'raw-type', `[${inner}] is a hand-picked type value. Read the token (var(--leading-…), var(--tracking-…)) instead.`);
        }
      } else if (/^leading-(.+)$/.test(token) && !NUMERIC_LEADING.test(token)) {
        const step = token.slice('leading-'.length);
        if (!TYPE_LEADINGS.has(step)) {
          push(block.at, 'off-scale-leading', `${token} is not a step of the leading scale. The steps are none, tight, snug, normal, relaxed, loose.`);
        }
      }
    }
  }

  // 6b. The token scale, in the screens. A screen names a step that exists; a step that does not
  //     exist is a value beside the scale, and the primitives are where a new step is added. The
  //     shared package is exempt because that is where those classes are written.
  const isScreen = isFeature || /^apps\/[^/]+\/(?:app|features)\//.test(relPath);
  if (isScreen) {
    for (const block of classStrings(source)) {
      for (const raw of block.text.split(/\s+/)) {
        const token = raw.replace(/^[a-z0-9@:-]+:/g, '').replace(/^!/, '');
        if (!token || token.includes('var(') || token.includes('[')) continue;
        const spacing = SPACING_UTIL_STEP.exec(token);
        if (spacing && !SPACING_TOKENS.has(spacing[1])) {
          push(
            block.at,
            'off-scale-spacing',
            `${token} is a spacing step with no token behind it. The scale is 1,2,3,4,6,8 (4 to 32 in tokens.css) plus 0 and px; add a step there if the product needs one.`,
          );
          continue;
        }
        if (RADIUS_UTIL.test(token)) {
          push(
            block.at,
            'raw-radius',
            `${token} is a radius that is not a token. A screen uses --radius, --radius-card or --radius-input (rounded-[var(--radius-card)]) or a primitive that already has the shape.`,
          );
          continue;
        }
        if (BORDER_WIDTH_UTIL.test(token)) {
          push(
            block.at,
            'raw-border',
            `${token} is a literal border width. The hairline comes from the primitive (Panel, Card, Table); a second width is a second edge.`,
          );
          continue;
        }
        if (PALETTE_UTIL.test(token)) {
          push(
            block.at,
            'raw-palette',
            `${token} is a Tailwind palette colour. Every colour in this app is a token (bg-[var(--surface)], text-[var(--foreground)]) or a tone on Alert/Stat/Meter.`,
          );
        }
      }
    }

    // 6c. The shell is a primitive. A screen that paints a shell region itself is a second shell,
    //     and the seven applications then drift apart one header at a time.
    if (!SHELL_REGION_ALLOWED.has(relPath)) {
      for (const match of source.matchAll(SHELL_REGION)) {
        push(
          match.index,
          'shell-region',
          `${match[0]} paints a shell region inside a screen. The shell owns the header, the navigation and the footer (AppShell/ShellFrame); a screen renders its content.`,
        );
      }
    }
  }

  // 7. A weight that is not one of the four the two families carry.
  for (const match of source.matchAll(/\bfont-weight\s*:\s*(\d+)/g)) {
    if (!['400', '500', '600', '700'].includes(match[1])) {
      push(match.index, 'off-scale-weight', `font-weight ${match[1]} is not in the ramp both scripts ship (400, 500, 600, 700).`);
    }
  }

  // 8. Numerals stay Latin in both languages.
  problems.push(...numeralProblems(relPath, source));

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
  const problems = [...checkFonts(root)];
  const ratchet = [];

  // A scope that matches nothing is the silent regression this guard exists to prevent: the
  // gate stays green while every rule reads an empty set. Name it instead.
  for (const [label, dirs] of Object.entries(scopes(root))) {
    const files = dirs.flatMap((dir) => walk(dir));
    if (files.length === 0) {
      problems.push({
        file: dirs.join(', '),
        line: 0,
        rule: 'empty-scope',
        message: `${label} matched no source file. Every rule that reads it would pass over an empty set; point the scope at where the code lives.`,
      });
    }
  }

  for (const relPath of sourceFiles(root)) {
    const source = readFileSync(join(root, relPath), 'utf8');

    // The hard rules carry a debt baseline of their own, keyed by file and holding the number
    // of findings that file is allowed. It may only go down, and it records a measured number
    // rather than a target: a file at its count reports nothing, one above it reports every
    // finding it has.
    const found = lintFile(relPath, source);
    // The budget is per rule, not per file: a file that trades a radius for a border has not paid
    // anything down, and a single count would have let it look like it had.
    const budget = baseline.hard?.[relPath] ?? {};
    const counts = new Map();
    for (const problem of found) counts.set(problem.rule, (counts.get(problem.rule) ?? 0) + 1);
    for (const [rule, count] of counts) {
      const allowed = typeof budget === 'number' ? budget : (budget[rule] ?? 0);
      if (count > allowed) problems.push(...found.filter((problem) => problem.rule === rule));
    }

    // The ratchet covers the screens. components/ui and layout own the class strings;
    // a screen is what must not grow its own padding and gaps.
    if (!isRatcheted(relPath)) continue;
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
    lines.push('Every screen is built from packages/design-tokens/tokens.css, packages/ui/src/styles/primitives.css and');
    lines.push('the page kit in src/components/ui. If something is missing there, add it there —');
    lines.push('not in the screen. That is the point of the layer: one place to change, and a new');
    lines.push('screen that looks like the rest without anyone styling it.');
    lines.push('');
  }
  return lines.join('\n');
}

export function buildBaseline(previous, counts, hard) {
  const metadata = Object.fromEntries(
    Object.entries(previous).filter(([key]) => key.startsWith('_')),
  );
  return { _note: '', ...metadata, ...counts, hard };
}

function writeBaseline() {
  const counts = {};
  const hard = {};
  for (const relPath of sourceFiles()) {
    const source = readFileSync(join(REPO_ROOT, relPath), 'utf8');
    const found = lintFile(relPath, source);
    if (found.length > 0) {
      const perRule = {};
      for (const problem of found) perRule[problem.rule] = (perRule[problem.rule] ?? 0) + 1;
      hard[relPath] = perRule;
    }
    if (!isRatcheted(relPath) || relPath.endsWith('.css')) continue;
    const count = rawSpacingCount(source);
    if (count > 0) counts[relPath] = count;
  }
  const previous = loadBaseline();
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  const sortedHard = Object.fromEntries(Object.entries(hard).sort(([a], [b]) => a.localeCompare(b)));
  const total = Object.values(sortedHard).reduce(
    (sum, rules) => sum + Object.values(rules).reduce((a, b) => a + b, 0),
    0,
  );
  const out = buildBaseline(previous, sorted, sortedHard);
  writeFileSync(BASELINE_PATH, JSON.stringify(out, null, 2) + '\n');
  process.stdout.write(
    `style layer: recorded ${Object.keys(sorted).length} screens, ${total} hard findings in ${Object.keys(sortedHard).length} files\n`,
  );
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
