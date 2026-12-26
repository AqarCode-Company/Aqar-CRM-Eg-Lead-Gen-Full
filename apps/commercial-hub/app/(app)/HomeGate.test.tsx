// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { I18nProvider } from '@aqar/i18n';

/**
 * The home route's session gate.
 *
 * This route read the workspace's proposals and rendered the screen to whoever asked for it. The
 * assertions are about who is allowed to see it and about the read: a signed-out visitor is sent to
 * the sign-in route, the proposals are not read at all, and nothing renders until authentication
 * has settled.
 */

const auth = vi.hoisted(() => ({
  value: {
    authReady: true,
    authConfigured: true,
    user: { uid: 'owner-1', email: 'owner@aqar.dev', displayName: 'Owner One' } as
      | { uid: string; email: string | null; displayName: string | null }
      | null,
  },
}));

const proposals = vi.hoisted(() => ({
  list: vi.fn(async () => ({ proposals: [], nextCursor: null })),
}));

vi.mock('@aqar/auth', () => ({ useAuth: () => auth.value }));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('../../features/proposals/proposalService', () => ({ proposalClient: proposals }));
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
  proposals.list.mockClear();
  nav.redirect.mockClear();
});

afterEach(cleanup);

describe('the Commercial Hub home gate', () => {
  it('sends a signed-out visitor to the sign-in route and reads no proposals', () => {
    auth.value = { ...auth.value, user: null };

    expect(() => renderGate()).toThrow('redirect:/login');
    expect(nav.redirect).toHaveBeenCalledWith('/login');
    expect(proposals.list).not.toHaveBeenCalled();
    expect(screen.queryByText('Proposals needing action')).toBeNull();
  });

  it('renders nothing before authentication settles', () => {
    auth.value = { ...auth.value, authReady: false };

    const { container } = renderGate();

    expect(container.textContent).toBe('');
    expect(proposals.list).not.toHaveBeenCalled();
    expect(nav.redirect).not.toHaveBeenCalled();
  });

  it('renders the screen and reads the proposals for a signed-in visitor', async () => {
    renderGate();

    expect(await screen.findByText('Proposals needing action')).toBeTruthy();
    expect(proposals.list).toHaveBeenCalledTimes(1);
    expect(nav.redirect).not.toHaveBeenCalled();
  });
});
