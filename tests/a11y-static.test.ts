import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Static accessibility guard.
 *
 * The browser audit (scripts/a11y/audit.mjs) catches what a rendered screen does. This catches the
 * classes of failure that are visible in the source, on every pull request, without a browser: they
 * are the ones that come back the moment someone adds a new screen by copying an old one.
 *
 * Each rule below names the failure it prevents. A deliberate exception is written as
 * `a11y-ok: <reason>` on the same line, so an exception has to argue for itself in review.
 */

/** The legacy app: every screen lived here before the journeys moved into apps/. */
const ROOT = join(process.cwd(), 'src');
/** The shared UI package: the primitives the screens are built from. */
const SHARED_UI_DIR = join(process.cwd(), 'packages', 'ui', 'src');
/** Where the apps live. Read from disk, so an eighth app is covered the day it lands. */
const APPS_DIR = join(process.cwd(), 'apps');
const APP_SUBDIRS = ['app', 'features'];

function appNames(): string[] {
  if (!existsSync(APPS_DIR)) return [];
  return readdirSync(APPS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/**
 * Every scope these rules read, named so an empty one fails by name.
 *
 * The rules were written when every screen sat under `src/`. The journeys are in
 * `apps/<app>/app` and `apps/<app>/features` now, so a scan of `src/` alone would pass while
 * covering none of the screens it exists to protect.
 */
const SCOPES: Record<string, string[]> = {
  'the legacy app under src/': [ROOT],
  'the shared UI package': [SHARED_UI_DIR],
  'the extracted apps under apps/': appNames().flatMap((app) =>
    APP_SUBDIRS.map((sub) => join(APPS_DIR, app, sub)),
  ),
};

function sourceFiles(dir: string): string[] {
  // A directory that does not exist is an empty set, not a crash: the zero-match suite below
  // reports it as the regression it is, naming the scope.
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    // Tests are not rendered; a test's own regex literals are not markup.
    if (/\.test\.tsx?$/.test(entry)) return [];
    return /\.tsx?$/.test(entry) ? [full] : [];
  });
}

/** Blank out comments and string-free noise that would produce false positives. */
function lines(path: string): Array<{ number: number; text: string }> {
  return readFileSync(path, 'utf8')
    .split('\n')
    .map((text, index) => ({ number: index + 1, text }));
}

const FILES = Object.values(SCOPES).flat().flatMap((dir) => sourceFiles(dir));

function offenders(rule: (text: string) => boolean): string[] {
  const found: string[] = [];
  for (const file of FILES) {
    for (const { number, text } of lines(file)) {
      if (text.includes('a11y-ok:')) continue;
      if (rule(text)) found.push(`${relative(process.cwd(), file)}:${number}: ${text.trim().slice(0, 120)}`);
    }
  }
  return found;
}

describe('accessibility, in the source', () => {
  it('every image carries an alt attribute, empty or not', () => {
    // An <img> with no alt is announced as its file name, or skipped with no hint that it mattered.
    const bad = offenders((line) => /<img\b/.test(line) && !/\balt=/.test(line));
    expect(bad, 'add alt="" for decorative images, or alt="what it shows"').toEqual([]);
  });

  it('nothing clickable is a bare div or span', () => {
    // A click handler on a non-interactive element is invisible to the keyboard. The check is
    // per tag, not per line, so a <div> that merely wraps a <Button onClick> is not a finding.
    // The dismissal scrim is the one documented exception: it is a mouse shortcut for closing a
    // panel that Escape also closes, and it never contains content of its own.
    const bad: string[] = [];
    for (const file of FILES) {
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(/<(div|span|li|td|tr)\b[^>]*onClick[^>]*>/gs)) {
        const tag = match[0];
        if (/role=|tabIndex=/.test(tag)) continue;
        if (/crm-shell-scrim/.test(tag)) continue;
        const line = text.slice(0, match.index).split('\n').length;
        // An exception has to say why, in the source, just above the tag.
        const above = text.split('\n').slice(Math.max(0, line - 5), line).join('\n');
        if (above.includes('a11y-ok:')) continue;
        bad.push(`${relative(process.cwd(), file)}:${line}: ${tag.replace(/\s+/g, ' ').slice(0, 110)}`);
      }
    }
    expect(bad, 'use a <button>, or add role and tabIndex and a key handler').toEqual([]);
  });

  it('no positive tabindex', () => {
    // A positive tabindex reorders the whole page for everyone after it.
    const bad = offenders((line) => /tabIndex=\{[1-9]/.test(line) || /tabindex="[1-9]/.test(line));
    expect(bad, 'only 0 and -1 are safe').toEqual([]);
  });

  it('removing the outline is always paired with a visible focus style', () => {
    // `outline-none` with no replacement leaves a keyboard user with no idea where they are.
    const bad = offenders((line) => /outline-none/.test(line) && !/focus-visible:/.test(line) && !/focus:/.test(line));
    expect(bad, 'pair outline-none with focus-visible:ring-* or focus-visible:border-*').toEqual([]);
  });

  it('a colour token set as text uses its text variant', () => {
    // The fill tokens are not legible as small text on the light theme; the -text variants are.
    const bad = offenders((line) =>
      /text-\[var\(--(accent|success|warning|error|info|primary)\)\]/.test(line),
    );
    expect(bad, 'use text-[var(--accent-text)] and friends; the fill token stays for fills').toEqual([]);
  });

  it('a progress bar has a name', () => {
    // role="progressbar" with no name announces only "progress bar". JSX spreads a tag over several
    // lines, so the name is looked for in the tag's neighbourhood rather than on its own line.
    const bad: string[] = [];
    for (const file of FILES) {
      const rows = lines(file);
      rows.forEach((row, index) => {
        if (!/role="progressbar"/.test(row.text)) return;
        const window = rows.slice(Math.max(0, index - 6), index + 7).map((item) => item.text).join(' ');
        if (!/aria-label|aria-labelledby|label=/.test(window)) {
          bad.push(`${relative(process.cwd(), file)}:${row.number}: ${row.text.trim().slice(0, 110)}`);
        }
      });
    }
    expect(bad, 'pass a label: Progress requires one').toEqual([]);
  });

  it('public mobile navigation is removed from the closed tab order and traps focus when open', () => {
    const source = readFileSync(join(process.cwd(), 'packages', 'ui', 'src', 'legal', 'PublicShell.tsx'), 'utf8');
    expect(source).toContain('useFocusTrap<HTMLElement>(menuOpen, menuButtonRef)');
    expect(source).toContain('crm-shell-sidebar-closed');
    expect(source).toContain("role={menuOpen ? 'dialog' : undefined}");
    expect(source).toContain('aria-modal={menuOpen ? true : undefined}');
    expect(source).toContain("event.key !== 'Escape'");
    expect(source).toContain('aria-haspopup="dialog"');
  });

  it('browser audit covers public legal routes and the full responsive viewport matrix', () => {
    const audit = readFileSync(join(process.cwd(), 'scripts/a11y/audit.mjs'), 'utf8');
    for (const route of ['/privacy-policy', '/terms', '/data-deletion', '/data-deletion/confirmed']) {
      expect(audit).toContain(route);
    }
    expect(audit).toContain('[320, 360, 375, 390, 430, 768, 820, 1024, 1280, 1440, 1920]');
    expect(audit).toContain("dialogPass(publicPage, 'فتح القائمة')");
  });

  it('the audit harness is wired into the package scripts', () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'));
    expect(pkg.scripts['audit:a11y']).toBe('node scripts/a11y/audit.mjs');
  });
});

/**
 * A guard that matches nothing is worse than no guard: the gate stays green and protects
 * nothing. Every scope is held to at least one source file, and every app on disk to at least
 * one file of its own, so a path that moves again fails here by name.
 */
describe('every static a11y scope matches files', () => {
  for (const [label, dirs] of Object.entries(SCOPES)) {
    it(`matches source files in ${label}`, () => {
      const files = dirs.flatMap((dir) => sourceFiles(dir));
      expect(
        files.length,
        `${label} matched no source file. Every rule that reads this scope would pass over an empty set; point it at where the code lives.`,
      ).toBeGreaterThan(0);
    });
  }

  it('matches source files in every app under apps/', () => {
    const apps = appNames();
    expect(apps.length, 'no app directory under apps/').toBeGreaterThan(0);
    for (const app of apps) {
      const files = APP_SUBDIRS.flatMap((sub) => sourceFiles(join(APPS_DIR, app, sub)));
      expect(files.length, `apps/${app} matched no source file under app/ or features/`).toBeGreaterThan(0);
    }
  });
});
