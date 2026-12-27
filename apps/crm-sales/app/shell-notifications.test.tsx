// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';

/**
 * The reminders bell belongs to the account that fetched it.
 *
 * The counts used to live in state with no owner. Signing out cleared them, but a second account
 * signing in on the same browser never passes through a signed-out frame, so the previous account's
 * snapshot survived the identity change and rendered - counts above the panel's loading and error
 * branches, the new identity's email underneath them. This is the test that says it cannot.
 */
const mocks = vi.hoisted(() => ({
  fetchWorkspaceReminders: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  signOut: vi.fn(),
  auth: {
    current: { uid: 'ws-a', email: 'a@example.test', displayName: 'A' } as {
      uid: string;
      email: string;
      displayName: string;
    },
  },
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/companies',
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@aqar/auth', () => ({
  useAuth: () => ({ authReady: true, user: mocks.auth.current, signOut: mocks.signOut }),
}));
vi.mock('./quick-add', () => ({ useQuickAdd: () => null }));
vi.mock('../features/crm/crmService', () => ({
  fetchWorkspaceReminders: mocks.fetchWorkspaceReminders,
  // The shell also wires the palette's record search; this file is about the bell.
  searchGlobalRecords: async () => [],
}));

const { AppShellHost } = await import('./shell');

const A_SNAPSHOT = {
  overdueCount: 3,
  dueTodayCount: 1,
  upcomingCount: 2,
  items: [{ id: 'a-1', summary: 'A-only-reminder' }],
};

function bellLabel(): string {
  const bell = document.querySelector('[data-shell-control="notifications"]');
  return bell?.getAttribute('aria-label') ?? '';
}

function renderShell() {
  return render(
    <I18nProvider initialLocale="en">
      <AppShellHost>
        <div>page</div>
      </AppShellHost>
    </I18nProvider>,
  );
}

afterEach(cleanup);

beforeEach(() => {
  mocks.auth.current = { uid: 'ws-a', email: 'a@example.test', displayName: 'A' };
  mocks.fetchWorkspaceReminders.mockReset();
});

describe('the reminders bell across an identity change', () => {
  it("renders account A's counts while A is signed in", async () => {
    mocks.fetchWorkspaceReminders.mockResolvedValue(A_SNAPSHOT);
    renderShell();
    await waitFor(() => expect(bellLabel()).toContain('6'));
  });

  it('shows none of the previous account while the new account is still loading', async () => {
    mocks.fetchWorkspaceReminders.mockResolvedValueOnce(A_SNAPSHOT);
    const { rerender } = renderShell();
    await waitFor(() => expect(bellLabel()).toContain('6'));

    // The second account signs in on the same browser. Its fetch never resolves, so anything that
    // renders now can only have come from the first account's snapshot.
    mocks.fetchWorkspaceReminders.mockReturnValue(new Promise(() => {}));
    mocks.auth.current = { uid: 'ws-b', email: 'b@example.test', displayName: 'B' };
    rerender(
      <I18nProvider initialLocale="en">
        <AppShellHost>
          <div>page</div>
        </AppShellHost>
      </I18nProvider>,
    );

    await waitFor(() => expect(bellLabel()).toMatch(/: 0$/));
    expect(screen.queryByText('A-only-reminder')).toBeNull();
  });

  it('shows none of the previous account when the new account’s fetch fails', async () => {
    mocks.fetchWorkspaceReminders.mockResolvedValueOnce(A_SNAPSHOT);
    const { rerender } = renderShell();
    await waitFor(() => expect(bellLabel()).toContain('6'));

    mocks.fetchWorkspaceReminders.mockRejectedValue(new Error('offline'));
    mocks.auth.current = { uid: 'ws-b', email: 'b@example.test', displayName: 'B' };
    rerender(
      <I18nProvider initialLocale="en">
        <AppShellHost>
          <div>page</div>
        </AppShellHost>
      </I18nProvider>,
    );

    await waitFor(() => expect(bellLabel()).toMatch(/: 0$/));
    expect(screen.queryByText('A-only-reminder')).toBeNull();
  });
});
