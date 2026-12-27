import { cleanup, render, screen } from '@testing-library/react';
import { existsSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { I18nProvider } from '@aqar/i18n';

/**
 * Every workspace route renders inside the one shell.
 *
 * The P7 slices added `/channels`, `/jobs`, `/matching`, `/reports` and `/settings` at the root of
 * `app/`, which is outside the `(app)` route group. Next.js applies `app/(app)/layout.tsx` - the
 * file that renders `AppShellHost` - only to routes inside that group, so those five would have
 * shipped with no header, no sidebar and no footer while `/` had all three. The gates render their
 * view directly; none of them supplies a shell of its own.
 *
 * Two assertions, because either one alone would be satisfiable by the wrong tree: the routes are
 * where the group can reach them, and the group really is what supplies the shell.
 */

vi.mock('@aqar/auth', () => ({ useAuth: () => ({ authReady: true, user: { uid: 'route-user' } }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/reports',
  useRouter: () => ({ push: () => {} }),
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
const WORKSPACE_ROUTES = ['campaigns', 'channels', 'imports', 'jobs', 'matching', 'reports', 'settings', 'social'];

// Unmount after each test: work the shell scheduled must not run once the test's window is gone.
afterEach(cleanup);

describe('the workspace routes render inside the shell', () => {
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
  });
});
