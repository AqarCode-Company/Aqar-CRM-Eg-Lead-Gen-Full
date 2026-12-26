import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Sign-in renders outside the workspace shell.
 *
 * The shell belongs on the pages behind the door. Every application renders its sign-in screen
 * either from a `/login` (or `/sign-in`) route outside the `(app)` group or from a gate that finds
 * no user inside it, so there are two ways for the chrome to leak back in: a shell host that keeps
 * rendering while signed out, and a route that wraps the form in the shell itself. Both are checked
 * here, from the source, because the failure is invisible in a green run - it is a layout that
 * looks wrong, which is exactly how it shipped.
 *
 * `LoginScreen` is the one component that renders the form, and it renders `AuthShell`, so a caller
 * cannot get the chrome by accident.
 */

const ROOT = process.cwd();
const APPS_DIR = join(ROOT, 'apps');

function appNames(): string[] {
  if (!existsSync(APPS_DIR)) return [];
  return readdirSync(APPS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/** Every application's shell host. */
function shellHosts(): string[] {
  return appNames()
    .map((app) => join(APPS_DIR, app, 'app', 'shell.tsx'))
    .filter((path) => existsSync(path));
}

/** Every sign-in route: `login` and `sign-in` at the root of an application's `app/`. */
function authRoutes(): string[] {
  return appNames()
    .flatMap((app) => ['login', 'sign-in'].map((name) => join(APPS_DIR, app, 'app', name, 'page.tsx')))
    .filter((path) => existsSync(path));
}

/**
 * The signed-out early return, in either shape the tree uses: step aside once the session resolves
 * with no user, or step aside until it resolves and while it is empty.
 */
const SIGNED_OUT_RETURN =
  /if \((!authReady \|\| !user|authReady && !user)\) return (?:<>\{children\}<\/>|<SignedOutFrame>\{children\}<\/SignedOutFrame>);/;

function shellProblems(source: string): string[] {
  const problems: string[] = [];
  if (!SIGNED_OUT_RETURN.test(source)) {
    problems.push('does not step aside when signed out, so the shell renders around the sign-in screen');
  }
  if (!/SignedOutFrame/.test(source)) {
    problems.push('steps aside into nothing, so the signed-out page has no main landmark');
  }
  if (source.includes('<LoginScreen')) {
    problems.push('renders the sign-in screen itself; the gate inside the group owns that');
  }
  return problems;
}

function routeProblems(source: string): string[] {
  const problems: string[] = [];
  if (/from\s+['"]@aqar\/ui(?:\/shell)?['"]/.test(source)) {
    problems.push('imports the workspace shell');
  }
  if (/<AppShell|<ShellFrame|AuthShell/.test(source) === false && !/LoginScreen|LoginGate|SignInGate/.test(source)) {
    problems.push('renders neither the sign-in screen nor the auth layout');
  }
  return problems;
}

describe('sign-in renders outside the workspace shell', () => {
  it('finds every application and its auth routes', () => {
    expect(appNames()).toHaveLength(7);
    expect(shellHosts()).toHaveLength(7);
    // Five applications carry a sign-in route today; the two without one render the form from
    // their gate only, which is why the shell-host check below is the load-bearing one.
    expect(authRoutes().length).toBeGreaterThanOrEqual(4);
  });

  it('steps every shell host aside when nobody is signed in', () => {
    const failures = shellHosts().flatMap((path) =>
      shellProblems(readFileSync(path, 'utf8')).map((problem) => `${relative(ROOT, path)}: ${problem}`),
    );

    expect(failures).toEqual([]);
  });

  it('keeps the sign-in route out of the shell', () => {
    const failures = authRoutes().flatMap((path) =>
      routeProblems(readFileSync(path, 'utf8')).map((problem) => `${relative(ROOT, path)}: ${problem}`),
    );

    expect(failures).toEqual([]);
  });

  it('rejects shell chrome imported from either public UI entrypoint', () => {
    const wrappedFromRoot = `import { ShellFrame } from "@aqar/ui";\nimport { LoginScreen } from '@aqar/auth/login-screen';\nexport default function Page() { return <ShellFrame><LoginScreen /></ShellFrame>; }`;
    const wrappedFromShell = `import { AppShell } from '@aqar/ui/shell';\nimport { LoginScreen } from '@aqar/auth/login-screen';\nexport default function Page() { return <AppShell><LoginScreen /></AppShell>; }`;
    expect(routeProblems(wrappedFromRoot).join(' ')).toContain('imports the workspace shell');
    expect(routeProblems(wrappedFromShell).join(' ')).toContain('imports the workspace shell');
  });

  it('renders the form inside the auth layout, from the one component every caller uses', () => {
    const loginScreen = readFileSync(join(ROOT, 'packages', 'auth', 'src', 'LoginScreen.tsx'), 'utf8');

    expect(loginScreen).toContain("from '@aqar/ui/auth'");
    expect(loginScreen).toContain('<AuthShell>');
    // The five regions the audit measures, marked on the screen itself.
    for (const region of ['card', 'form', 'field', 'submit', 'footer']) {
      expect(loginScreen.includes(`data-a11y-auth="${region}"`) || readFileSync(join(ROOT, 'packages', 'ui', 'src', 'auth', 'AuthShell.tsx'), 'utf8').includes(`data-a11y-auth="${region}"`)).toBe(true);
    }
  });

  it('gives every application a password-reset route beside its sign-in route', () => {
    // The reset screen is public, so it lives outside `(app)` and is reachable from the card. A
    // sign-in route without one would leave the "forgot password" link dead in that application.
    expect(authRoutes()).toHaveLength(7);

    const missing = appNames()
      .map((app) => join(APPS_DIR, app, 'app', 'reset-password', 'page.tsx'))
      .filter((path) => !existsSync(path));

    expect(missing.map((path) => relative(ROOT, path))).toEqual([]);
  });

  it('keeps the reset route out of the shell and inside the auth layout', () => {
    const resetRoutes = appNames()
      .map((app) => join(APPS_DIR, app, 'app', 'reset-password', 'page.tsx'))
      .filter((path) => existsSync(path));

    const failures = resetRoutes.flatMap((path) => {
      const source = readFileSync(path, 'utf8');
      const problems: string[] = [];
      if (/from '@aqar\/ui\/shell'/.test(source)) problems.push('imports the workspace shell');
      if (!source.includes('ResetPasswordScreen')) problems.push('does not render the shared reset screen');
      return problems.map((problem) => `${relative(ROOT, path)}: ${problem}`);
    });

    expect(failures).toEqual([]);
  });

  it('links the sign-in card to the reset route it can always reach', () => {
    const loginScreen = readFileSync(join(ROOT, 'packages', 'auth', 'src', 'LoginScreen.tsx'), 'utf8');

    // One path for all seven applications: the sign-in route is `/sign-in` in Growth & Operations,
    // so a per-app href under it would be a dead link in one of them.
    expect(loginScreen).toContain('href="/reset-password"');
    expect(loginScreen).toContain("t('app.forgotPassword')");
  });

  it('fails the wrong change: a host that keeps its chrome while signed out', () => {
    const source = readFileSync(shellHosts()[0], 'utf8');
    expect(shellProblems(source)).toEqual([]);

    const broken = source.replace(SIGNED_OUT_RETURN, '');
    expect(shellProblems(broken).length).toBeGreaterThan(0);
    expect(shellProblems(broken).join(' ')).toContain('signed out');
  });
});
