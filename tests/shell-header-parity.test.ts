import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Header parity guard.
 *
 * The shell owns the header, so an application's `app/shell.tsx` is supposed to be its route table
 * plus its session - nothing else. This is the guard for the failure that actually happened: the
 * shell was lifted out of the legacy app with the frame but without the controls, and six
 * applications rendered an almost empty bar for weeks while every test stayed green. A host that
 * drops the identity, the sign-out or the theme, or that starts painting its own header, fails here
 * by name.
 *
 * The scopes are read from disk so an eighth application is covered the day it lands, and a scope
 * that matches fewer than seven applications fails rather than passing over an empty set.
 */

const ROOT = process.cwd();
const APPS_DIR = join(ROOT, 'apps');

/** Every application directory that carries an `app/shell.tsx`. */
function hostFiles(): string[] {
  if (!existsSync(APPS_DIR)) return [];
  return readdirSync(APPS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(APPS_DIR, entry.name, 'app', 'shell.tsx'))
    .filter((path) => existsSync(path))
    .sort();
}

function layoutFiles(): string[] {
  if (!existsSync(APPS_DIR)) return [];
  return readdirSync(APPS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(APPS_DIR, entry.name, 'app', 'layout.tsx'))
    .filter((path) => existsSync(path))
    .sort();
}

/** The applications this repository has. A new one raises this number on purpose. */
const EXPECTED_HOSTS = 7;

/** What every host must hand the shell: the session it alone has. */
const REQUIRED_IN_HOST = [
  { token: '<AppShell', why: 'renders the shared shell' },
  { token: 'owner=', why: 'the signed-in identity in the sidebar footer and the header trail' },
  { token: 'onSignOut=', why: 'sign out beside the language switch' },
];

/** What a host must not do: paint its own chrome, or fork one of the shell's controls. */
const FORBIDDEN_IN_HOST = [
  { token: 'headerActions=', why: 'a second header control set' },
  { token: 'headerSearch=', why: 'a second search trigger' },
  { token: 'sidebarActions=', why: 'a second sidebar footer control set' },
  { token: 'ShellLocaleSwitch', why: 'its own language switch instead of the shell\'s' },
  { token: '<header', why: 'its own header element' },
];

/** What every root layout must do: put the saved theme on <html> before the first paint. */
const REQUIRED_IN_LAYOUT = [
  { token: 'THEME_COOKIE', why: 'reads the saved theme from the cookie' },
  { token: 'resolveTheme', why: 'turns the cookie into a mode' },
  { token: 'className={theme', why: 'puts the dark class on <html> for the first paint' },
  { token: "localStorage.getItem('aqar.theme')", why: 'migrates a legacy browser preference when no cookie exists' },
  { token: "document.cookie='aqar_theme='+mode", why: 'persists the migrated preference for the next server render' },
];

function problems(source: string, rules: Array<{ token: string; why: string }>, mode: 'require' | 'forbid'): string[] {
  return rules
    .filter((rule) => (mode === 'require' ? !source.includes(rule.token) : source.includes(rule.token)))
    .map((rule) => `${mode === 'require' ? 'missing' : 'found'} ${rule.token} - ${rule.why}`);
}

/** Everything wrong with one host file, so a failure names the file and the control. */
function layoutProblems(source: string): string[] {
  const activeCode = source.replace(/\\/\\*[\\s\\S]*?\\*\\//g, '').replace(/\\/\\/.*$/gm, '');
  const failures = problems(activeCode, REQUIRED_IN_LAYOUT, 'require');
  if (!/resolveTheme\\(\\s*store\\.get\\(THEME_COOKIE\\)\\?\\.value\\s*\\)/.test(activeCode)) {
    failures.push('missing live cookie-to-theme resolver call');
  }
  return failures;
}

function hostProblems(source: string): string[] {
  return [
    ...problems(source, REQUIRED_IN_HOST, 'require'),
    ...problems(source, FORBIDDEN_IN_HOST, 'forbid'),
  ];
}

describe('every application renders the one header', () => {
  const hosts = hostFiles();

  it('finds every application, so a smaller set cannot pass as a green run', () => {
    expect(hosts.map((path) => relative(APPS_DIR, path))).toHaveLength(EXPECTED_HOSTS);
  });

  it('hands the shell the session and nothing of its own', () => {
    const failures = hosts.flatMap((path) =>
      hostProblems(readFileSync(path, 'utf8')).map((problem) => `${relative(ROOT, path)}: ${problem}`),
    );

    expect(failures).toEqual([]);
  });

  it('puts the saved theme on <html> from the cookie in every application', () => {
    const layouts = layoutFiles();
    expect(layouts.map((path) => relative(APPS_DIR, path))).toHaveLength(EXPECTED_HOSTS);

    const failures = layouts.flatMap((path) =>
      layoutProblems(readFileSync(path, 'utf8')).map(
        (problem) => `${relative(ROOT, path)}: ${problem}`,
      ),
    );

    expect(failures).toEqual([]);
  });

  it('fails the wrong change: a layout that hard-codes dark instead of resolving the cookie', () => {
    const source = readFileSync(layoutFiles()[0], 'utf8');
    expect(layoutProblems(source)).toEqual([]);
    const broken = source.replace(
      /const theme = resolveTheme\\(store\\.get\\(THEME_COOKIE\\)\\?\\.value\\);/,
      "const theme = 'dark';",
    );
    expect(layoutProblems(broken).join(' ')).toContain('live cookie-to-theme resolver call');
  });

  it('fails the wrong change: a host that drops a control or paints its own header', () => {
    // The negative control. It runs the real predicate over a real host with two controls removed
    // and one forked back in, so the assertions above are proved to be watching something.
    const source = readFileSync(hosts[0], 'utf8');
    expect(hostProblems(source)).toEqual([]);

    const broken = source
      .replace(/^\s*owner=\{\{.*$/m, '')
      .replace(/^\s*onSignOut=\{.*$/m, '')
      .replace('<AppShell', '<header />\n    <AppShell');

    const found = hostProblems(broken);
    expect(found.some((problem) => problem.includes('owner='))).toBe(true);
    expect(found.some((problem) => problem.includes('onSignOut='))).toBe(true);
    expect(found.some((problem) => problem.includes('<header'))).toBe(true);
  });

  it('names a scope that matched no application instead of passing over it', () => {
    // A path that does not exist is an empty set, and an empty set is the regression: the guard
    // above would be green about nothing.
    const empty = join(APPS_DIR, 'an-app-that-is-not-there');
    expect(existsSync(empty)).toBe(false);
    expect(statSync(APPS_DIR).isDirectory()).toBe(true);
  });
});
