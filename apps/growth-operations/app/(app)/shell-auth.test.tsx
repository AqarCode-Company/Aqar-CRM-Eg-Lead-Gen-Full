import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

/**
 * The shell is the product's chrome, and a signed-out visitor has not earned it.
 *
 * The (app) group renders AppShellHost around every protected route, and those routes render a
 * login screen when there is no user. Before this, the header, sidebar and footer were drawn around
 * that login screen: a visitor who was not signed in could see the whole navigation of an
 * application they had no access to.
 */

vi.mock('@aqar/auth', () => ({ useAuth: () => ({ authReady: true, user: null }) }));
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

const { AppShellHost } = await import('../shell');

describe('the shell around a protected route', () => {
  it('is not rendered for a signed-out visitor', () => {
    const { container } = render(
      <AppShellHost initialLocale="ar">
        <p>sign in</p>
      </AppShellHost>,
    );
    expect(container.querySelector('.crm-shell-nav')).toBeNull();
    expect(container.querySelector('.crm-shell-footer')).toBeNull();
    expect(container.textContent).toContain('sign in');
  });
  it('gives the signed-out page exactly one main landmark', () => {
    const { container } = render(
      <AppShellHost initialLocale="ar">
        <p>sign in</p>
      </AppShellHost>,
    );
    const mains = container.querySelectorAll('main');
    expect(mains).toHaveLength(1);
    expect(mains[0].textContent).toContain('sign in');
  });
});
