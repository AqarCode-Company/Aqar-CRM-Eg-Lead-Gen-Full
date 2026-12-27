import { cleanup, render, screen } from '@testing-library/react';
import { existsSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { I18nProvider } from '@aqar/i18n';

/**
 * The home route renders inside the one shell.
 *
 * `app/(app)/layout.tsx` is the file that renders `AppShellHost`. A route written at the root of
 * `app/` is outside that group and would ship with no header, no sidebar and no footer, while the
 * route inside it has all three. Two assertions, because either alone would be satisfiable by the
 * wrong tree: the route is where the group can reach it, and the group really is what supplies the
 * chrome.
 */

const auth = vi.hoisted(() => ({ value: { authReady: true, user: { uid: 'owner-1' } as { uid: string } | null } }));
vi.mock('@aqar/auth', () => ({ useAuth: () => auth.value }));

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: () => {} }),
}));
vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: { children: ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { default: AppLayout } = await import('./layout');

// Unmount after each test: work the shell scheduled must not run once the test's window is gone.
afterEach(cleanup);

describe('the home route renders inside the shell', () => {
  it('is inside the (app) group, not at the root of app/', () => {
    expect(existsSync('app/(app)/page.tsx')).toBe(true);
    expect(existsSync('app/page.tsx')).toBe(false);
  });

  it('serves the solution workspace inside the (app) group, index and one solution alike', () => {
    // The workspace is two routes over one screen: the list, and one solution by id. Both are
    // inside the group so both render in the shell, and both are real URLs so a solution can be
    // sent to a colleague and reloaded.
    expect(existsSync('app/(app)/solutions/page.tsx')).toBe(true);
    expect(existsSync('app/(app)/solutions/[id]/page.tsx')).toBe(true);
  });

  it('serves the login route outside the (app) group, where a signed-out visitor can reach it', () => {
    // The audit walks a deployed app signed out and needs a screen with a sign-in field on it. A
    // route inside the group would render the shell around the sign-in screen, or refuse to render
    // at all, which is the state this app used to be in.
    expect(existsSync('app/login/page.tsx')).toBe(true);
    expect(existsSync('app/(app)/login/page.tsx')).toBe(false);
  });

  it('renders the shell navigation around whatever the group contains', async () => {
    const { container } = render(<I18nProvider initialLocale="ar">{await AppLayout({ children: <div>route content</div> })}</I18nProvider>);
    // The real AppShell, not a mock: `crm-shell-nav` is its sidebar navigation and
    // `crm-shell-footer` is the footer, so both landmarks prove the chrome is there.
    expect(container.querySelector('.crm-shell-nav')).toBeTruthy();
    expect(container.querySelector('.crm-shell-footer')).toBeTruthy();
    expect(screen.getByText('route content')).toBeTruthy();
  });
  it('does not render navigation before sign-in', async () => {
    auth.value.user = null;
    try {
      const { container, unmount } = render(<I18nProvider initialLocale="ar">{await AppLayout({ children: <div>sign-in content</div> })}</I18nProvider>);
      expect(container.querySelector('.crm-shell-nav')).toBeNull();
      expect(container.querySelector('.crm-shell-footer')).toBeNull();
      expect(screen.getByText('sign-in content')).toBeTruthy();
      unmount();
    } finally {
      auth.value.user = { uid: 'owner-1' };
    }
  });
});
