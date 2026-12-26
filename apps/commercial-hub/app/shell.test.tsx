import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ authReady: false, user: null as null | { uid: string } }));

vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
vi.mock('next/navigation', () => ({ usePathname: () => '/websites' }));
vi.mock('@aqar/auth', () => ({ useAuth: () => auth }));
vi.mock('@aqar/i18n', () => ({
  I18nProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useI18n: () => ({ t: (key: string) => key }),
}));
vi.mock('@aqar/ui/primitives', () => ({ LoadingState: () => <div>Resolving shell auth</div> }));
vi.mock('@aqar/ui/shell', () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div data-testid="app-shell">{children}</div>,
  // The signed-out frame, reduced to what this test needs to see: the page's content with none of
  // the shell's chrome. It is a div here, not the module's <main>, because this file sits in an app
  // scope where the source rule allows a landmark only where one is owned; the landmark itself is
  // asserted against the real module in (app)/shell-auth.test.tsx.
  SignedOutFrame: ({ children }: { children: React.ReactNode }) => <div data-testid="signed-out-frame">{children}</div>,
  ShellLocaleSwitch: () => null,
  shellLabels: () => ({}),
  shellNavigation: () => [],
}));

import { AppShellHost } from './shell';

afterEach(() => {
  cleanup();
  auth.authReady = false;
  auth.user = null;
});

describe('Commercial Hub shell auth boundary', () => {
  it('keeps shell chrome mounted while signed-in status is unresolved', () => {
    render(<AppShellHost initialLocale="ar"><div>Protected page</div></AppShellHost>);
    expect(screen.getByTestId('app-shell')).toBeTruthy();
    expect(screen.getByText('Resolving shell auth')).toBeTruthy();
    expect(screen.queryByText('Protected page')).toBeNull();
  });

  it('keeps shell chrome for a resolved signed-in user', () => {
    auth.authReady = true;
    auth.user = { uid: 'user-1' };
    render(<AppShellHost initialLocale="ar"><div>Protected page</div></AppShellHost>);
    expect(screen.getByTestId('app-shell')).toBeTruthy();
    expect(screen.getByText('Protected page')).toBeTruthy();
  });

  it('strips shell chrome only after authentication resolves without a user', () => {
    auth.authReady = true;
    render(<AppShellHost initialLocale="ar"><div>Sign in required</div></AppShellHost>);
    expect(screen.queryByTestId('app-shell')).toBeNull();
    expect(screen.getByText('Sign in required')).toBeTruthy();
    expect(screen.getByTestId('signed-out-frame').textContent).toContain('Sign in required');
  });
});
