import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * One main landmark per page, in the source.
 *
 * A page renders exactly one `<main>`. The shell owns it (`ShellFrame`), the signed-out frame owns
 * it when the shell steps aside (`SignedOutFrame`), the sign-in screen owns its own (`AuthShell`,
 * which steps down to a column when the frame is above it), and the bare routes own theirs
 * (`loading.tsx`, `error.tsx`, `not-found.tsx`, and the app that still lives outside the shell).
 * Every other component renders *inside* one of those, so a `<main>` in a screen, a gate or a
 * feature view is a second landmark on the page it lands on.
 *
 * Why a static rule as well as the browser audit: the audit only sees the routes a run opens, and
 * until this change it asked `document.querySelector('main')`, which a page with two mains
 * answers truthy. This rule sees every file on every pull request, including the screens no run
 * has signed in to yet.
 */

const ROOT = process.cwd();
const APPS_DIR = join(ROOT, 'apps');
const SHARED_UI_DIR = join(ROOT, 'packages', 'ui', 'src');

/** The files allowed to render a `<main>`, each with the page it is the landmark for. */
const ALLOWED: Record<string, string> = {
  'packages/ui/src/shell/ShellFrame.tsx': 'the signed-in shell: the one main every app route scrolls in',
  'packages/ui/src/auth/AuthShell.tsx': 'the sign-in screen, which renders outside the shell',
  'packages/ui/src/shell/SignedOutFrame.tsx':
    'the frame the shell steps aside into, so a signed-out protected route still has one main',
  'apps/commercial-hub/features/proposals/ClientOfferView.tsx':
    'the page a client opens from a private link, which renders without the shell',
  'apps/venture-studio/app/providers.tsx': 'the runtime status screen renders without the shell',
};

/**
 * A bare route file: it renders in place of the shell, so its `<main>` is the page's only one.
 *
 * `loading.tsx` is deliberately not in this list. It is a fallback *above* `(app)/layout.tsx`, so
 * while a route streams it is in the document next to the shell's `<main id="crm-main">` rather
 * than in place of it - two landmarks, which is the state a strict locator refused to resolve in
 * run 171 (#431). The seven route-level fallbacks paint a `<div>`, and
 * `scripts/check-harness-locators.mjs` holds them to it in the e2e job.
 */
function isBareRoute(rel: string): boolean {
  return /^apps\/[^/]+\/app\/(error|not-found)\.tsx$/.test(rel);
}

function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'dist') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(tsx|jsx|ts|js)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function scopes(): string[] {
  const apps = existsSync(APPS_DIR)
    ? readdirSync(APPS_DIR, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .flatMap((entry) => [join(APPS_DIR, entry.name, 'app'), join(APPS_DIR, entry.name, 'features')])
    : [];
  return [SHARED_UI_DIR, ...apps];
}

/** Strip comments, so the rule reads code and a comment that mentions `<main>` is not a hit. */
function code(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

describe('main landmarks in the source', () => {
  it('has a scope to read, so an empty scan cannot pass', () => {
    const files = scopes().flatMap((dir) => walk(dir));
    expect(files.length).toBeGreaterThan(50);
  });

  it('renders a main only in the shell, the sign-in shell, and the bare routes', () => {
    const offenders: string[] = [];
    for (const dir of scopes()) {
      for (const file of walk(dir)) {
        const rel = relative(ROOT, file).split('\\').join('/');
        if (ALLOWED[rel] || isBareRoute(rel)) continue;
        const text = code(readFileSync(file, 'utf8'));
        if (/<main[\s>]/.test(text) || /createElement\(\s*['"]main['"]/.test(text)) offenders.push(rel);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('keeps the shell as the one main a screen inside it renders', () => {
    const shell = code(readFileSync(join(ROOT, 'packages/ui/src/shell/ShellFrame.tsx'), 'utf8'));
    expect(shell.match(/<main[\s>]/g)).toHaveLength(1);
  });

  it('counts the mains in the audit instead of asking whether one exists', () => {
    const audit = readFileSync(join(ROOT, 'scripts/a11y/audit.mjs'), 'utf8');
    expect(audit).toContain("mainCount: document.querySelectorAll('main').length");
    expect(audit).not.toContain("hasMain: Boolean(document.querySelector('main'))");
  });
});
