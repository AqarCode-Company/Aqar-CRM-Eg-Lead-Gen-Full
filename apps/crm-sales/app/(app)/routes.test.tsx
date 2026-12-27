import { cleanup, render, screen } from '@testing-library/react';
import { existsSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { I18nProvider } from '@aqar/i18n';

/**
 * Every workspace route renders inside the one shell.
 *
 * #242 added `/prospects`, `/contacts`, `/companies`, `/activities`, `/follow-ups` and
 * `/opportunities` at the root of `app/`, which is outside the `(app)` route group. Next.js applies
 * `app/(app)/layout.tsx` - the file that renders `AppShellHost` - only to routes inside that group,
 * so those six would have shipped with no header, no sidebar and no footer while `/` had all three.
 * The gates do not render a shell of their own; they render the view directly.
 *
 * Two assertions, because either one alone would be satisfiable by the wrong tree: the routes are
 * where the group can reach them, and the group really is what supplies the shell.
 */

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/prospects',
  useRouter: () => ({ push: () => {} }),
}));
// The shell reads the session, so the group needs one: without it the header has no identity and
// no sign-out to render. `signedIn` lets a test flip it, which is the state the next case is about.
const session = vi.hoisted(() => ({ signedIn: true }));
vi.mock('@aqar/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@aqar/auth')>()),
  useAuth: () => ({
    authReady: true,
    user: session.signedIn
      ? { uid: 'user-1', displayName: 'Mostafa', email: 'mostafa@example.com' }
      : null,
    signOut: () => {},
  }),
}));
vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { default: WorkspaceLayout } = await import('./layout');

/** The routes that must sit inside the group, by the folder name they use under `app/`. */
const WORKSPACE_ROUTES = ['activities', 'companies', 'contacts', 'follow-ups', 'opportunities', 'prospects'];

describe('the workspace routes render inside the shell', () => {
  beforeEach(() => {
    cleanup();
    session.signedIn = true;
  });

  it.each(WORKSPACE_ROUTES)('%s is inside the (app) group, not at the root of app/', (route) => {
    expect(existsSync(`app/(app)/${route}/page.tsx`)).toBe(true);
    expect(existsSync(`app/${route}/page.tsx`)).toBe(false);
  });

  it('renders the shell navigation around whatever the group contains', async () => {
    const { container } = render(<I18nProvider initialLocale="ar">{await WorkspaceLayout({ children: <div>route content</div> })}</I18nProvider>);
    // The real AppShell, not a mock: `crm-shell-nav` is its sidebar navigation and
    // `crm-shell-footer` is the footer, so both landmarks prove the chrome is there.
    expect(container.querySelector('.crm-shell-nav')).toBeTruthy();
    expect(container.querySelector('.crm-shell-footer')).toBeTruthy();
    expect(screen.getByText('route content')).toBeTruthy();

    // The header is the shell's, controls included: the search trigger, the reminders bell this
    // application can answer for, the theme switch and the quick add the host does not have, then
    // the language switch and sign out in the sidebar footer. A control going missing again fails
    // here rather than in a screenshot.
    const header = Array.from(container.querySelectorAll('.crm-shell-header [data-shell-control]')).map(
      (node) => node.getAttribute('data-shell-control'),
    );
    expect(header).toEqual(['search', 'scope', 'notifications', 'theme', 'quick-add']);
    const footer = Array.from(container.querySelectorAll('.crm-shell-sidebar [data-shell-control]')).map(
      (node) => node.getAttribute('data-shell-control'),
    );
    expect(footer).toEqual(['locale', 'sign-out']);
  });

  it('renders no chrome around the sign-in screen when nobody is signed in', async () => {
    session.signedIn = false;
    const { container } = render(<I18nProvider initialLocale="ar">{await WorkspaceLayout({ children: <div>route content</div> })}</I18nProvider>);

    // The shell belongs on the pages behind the door: a signed-out route renders the sign-in screen
    // on its own, with no header, sidebar, footer or breadcrumb beside the form.
    expect(container.querySelector('.crm-shell-header')).toBeNull();
    expect(container.querySelector('.crm-shell-sidebar')).toBeNull();
    expect(container.querySelector('.crm-shell-footer')).toBeNull();
    expect(screen.getAllByText('route content').length).toBeGreaterThan(0);
  });
});
