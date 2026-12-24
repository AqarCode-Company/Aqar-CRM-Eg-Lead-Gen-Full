// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';

/**
 * The home route's session gate.
 *
 * What it has to prove is the order the other applications keep: nothing is read before there is
 * a signed-in user, and what the screen shows is the workspace the API returned rather than a
 * placeholder. So the assertions are about the read - who it was made for, that it was not made at
 * all when signed out, and that the values on the page are the ones it returned - not that the
 * component mounted.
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

const api = vi.hoisted(() => ({
  doc: vi.fn((_db: unknown, collection: string, id: string) => ({ collection, id })),
  getDoc: vi.fn(),
}));

vi.mock('@aqar/auth', () => ({ useAuth: () => auth.value }));
// The gate no longer renders the sign-in screen itself: a signed-out visitor is sent to the
// login route, so the mock throws the way next/navigation's redirect does, and the test proves
// the screen was never reached.
const nav = vi.hoisted(() => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
}));
vi.mock('next/navigation', () => ({ redirect: nav.redirect }));
vi.mock('@aqar/api-client', () => ({ doc: api.doc, getDoc: api.getDoc }));

const { HomeGate } = await import('./HomeGate');

const workspace = {
  ownerName: 'Owner One',
  ownerEmail: 'owner@aqar.dev',
  locale: 'en',
  timezone: 'Europe/London',
  pageSize: 100,
  createdAt: '2026-01-05T10:00:00.000Z',
};
const snapshot = { id: 'owner-1', exists: () => true, data: () => workspace };

function renderGate() {
  return render(
    <I18nProvider initialLocale="en">
      <HomeGate />
    </I18nProvider>,
  );
}

beforeEach(() => {
  auth.value = {
    authReady: true,
    authConfigured: true,
    user: { uid: 'owner-1', email: 'owner@aqar.dev', displayName: 'Owner One' },
  };
  api.getDoc.mockReset();
  api.doc.mockClear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('the home route gate', () => {
  it('sends a signed-out visitor to the login route and reads nothing', () => {
    auth.value = { ...auth.value, user: null };

    expect(() => renderGate()).toThrow('redirect:/login');
    expect(nav.redirect).toHaveBeenCalledWith('/login');
    expect(api.getDoc).not.toHaveBeenCalled();
  });

  it('waits for authentication to settle before reading the workspace', async () => {
    auth.value = { ...auth.value, authReady: false };
    api.getDoc.mockResolvedValue(snapshot);
    const { rerender } = renderGate();
    expect(api.getDoc).not.toHaveBeenCalled();

    auth.value = { ...auth.value, authReady: true };
    rerender(<I18nProvider initialLocale="en"><HomeGate /></I18nProvider>);
    expect(await screen.findByText('owner@aqar.dev')).toBeTruthy();
    expect(api.getDoc).toHaveBeenCalledTimes(1);
    expect(api.doc).toHaveBeenCalledWith({ kind: 'postgres-api' }, 'workspaces', 'owner-1');
    expect(api.getDoc).toHaveBeenCalledWith({ collection: 'workspaces', id: 'owner-1' });
  });

  it('renders the workspace record the API returned for the signed-in user', async () => {
    api.getDoc.mockResolvedValue(snapshot);

    renderGate();

    expect(await screen.findByText('owner@aqar.dev')).toBeTruthy();
    expect(screen.getByText('Europe/London')).toBeTruthy();
    expect(screen.getByText('100')).toBeTruthy();
    expect(api.doc).toHaveBeenCalledWith({ kind: 'postgres-api' }, 'workspaces', 'owner-1');
    expect(api.getDoc).toHaveBeenCalledWith({ collection: 'workspaces', id: 'owner-1' });
  });

  it('shows the read failure and reads again when the retry is pressed', async () => {
    api.getDoc.mockRejectedValueOnce(new Error('workspace read failed')).mockResolvedValue(snapshot);

    renderGate();

    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(screen.queryByText('Europe/London')).toBeNull();

    fireEvent.click(retry);

    await waitFor(() => expect(api.getDoc).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Europe/London')).toBeTruthy();
  });
});
