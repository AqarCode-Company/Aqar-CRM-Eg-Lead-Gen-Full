// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { I18nProvider } from '@aqar/i18n';

/**
 * The home route's session gate.
 *
 * This route used to render its screen to whoever asked for it, so the assertions here are about
 * who is allowed to see it: a signed-out visitor is sent to the sign-in route and the screen is
 * never rendered, and nothing renders at all until authentication has settled. The copy of the
 * screen itself is the view's test, next door.
 */

const auth = vi.hoisted(() => ({
  value: {
    authReady: true,
    authConfigured: true,
    user: { uid: 'owner-1', email: 'owner@aqar.dev', displayName: 'Owner One' } as {
      uid: string;
      email: string | null;
      displayName: string | null;
    } | null,
  },
}));

vi.mock('@aqar/auth', () => ({ useAuth: () => auth.value }));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
// A signed-out visitor is sent to the sign-in route, so the mock throws the way next/navigation's
// redirect does, and the test proves the screen was never reached.
const nav = vi.hoisted(() => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
}));
vi.mock('next/navigation', () => ({ redirect: nav.redirect }));

const { HomeGate } = await import('./HomeGate');

const renderGate = () =>
  render(
    <I18nProvider initialLocale="en">
      <HomeGate />
    </I18nProvider>,
  );

beforeEach(() => {
  auth.value = {
    authReady: true,
    authConfigured: true,
    user: { uid: 'owner-1', email: 'owner@aqar.dev', displayName: 'Owner One' },
  };
  nav.redirect.mockClear();
});

afterEach(cleanup);

describe('the Growth & Operations home gate', () => {
  it('sends a signed-out visitor to the sign-in route and never renders the screen', () => {
    auth.value = { ...auth.value, user: null };

    expect(() => renderGate()).toThrow('redirect:/sign-in');
    expect(nav.redirect).toHaveBeenCalledWith('/sign-in');
    expect(screen.queryByRole('navigation', { name: 'Growth & Operations screens' })).toBeNull();
  });

  it('renders nothing before authentication settles', () => {
    auth.value = { ...auth.value, authReady: false };

    const { container } = renderGate();

    expect(container.textContent).toBe('');
    expect(nav.redirect).not.toHaveBeenCalled();
    expect(screen.queryByRole('navigation', { name: 'Growth & Operations screens' })).toBeNull();
  });

  it('renders the screen for a signed-in visitor', () => {
    renderGate();

    expect(screen.getByRole('navigation', { name: 'Growth & Operations screens' })).toBeTruthy();
    expect(nav.redirect).not.toHaveBeenCalled();
  });

  it('says authentication is unconfigured rather than showing the workspace screen', () => {
    auth.value = { ...auth.value, authConfigured: false, user: null };

    renderGate();

    expect(screen.queryByRole('navigation', { name: 'Growth & Operations screens' })).toBeNull();
    expect(nav.redirect).not.toHaveBeenCalled();
  });
});
