import { render, screen } from '@testing-library/react';
import { existsSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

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
  it.each(WORKSPACE_ROUTES)('%s is inside the (app) group, not at the root of app/', (route) => {
    expect(existsSync(`app/(app)/${route}/page.tsx`)).toBe(true);
    expect(existsSync(`app/${route}/page.tsx`)).toBe(false);
  });

  it('renders the shell navigation around whatever the group contains', async () => {
    const { container } = render(await WorkspaceLayout({ children: <div>route content</div> }));
    // The real AppShell, not a mock: `crm-shell-nav` is its sidebar navigation and
    // `crm-shell-footer` is the footer, so both landmarks prove the chrome is there.
    expect(container.querySelector('.crm-shell-nav')).toBeTruthy();
    expect(container.querySelector('.crm-shell-footer')).toBeTruthy();
    expect(screen.getByText('route content')).toBeTruthy();
  });
});
