// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';
import type { WorkspaceSummary } from '../../features/workspace/workspaceService';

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

const service = vi.hoisted(() => ({ fetchWorkspaceSummary: vi.fn() }));

vi.mock('@aqar/auth', () => ({ useAuth: () => auth.value }));
vi.mock('@aqar/auth/login-screen', () => ({ LoginScreen: () => <p>sign-in-screen</p> }));
vi.mock('../../features/workspace/workspaceService', () => ({
  fetchWorkspaceSummary: (...args: unknown[]) => service.fetchWorkspaceSummary(...args),
}));

const { HomeGate } = await import('./HomeGate');

const workspace: WorkspaceSummary = {
  id: 'owner-1',
  ownerName: 'Owner One',
  ownerEmail: 'owner@aqar.dev',
  locale: 'en',
  timezone: 'Europe/London',
  pageSize: 100,
  createdAt: '2026-01-05T10:00:00.000Z',
  provisioned: true,
};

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
  service.fetchWorkspaceSummary.mockReset();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('the home route gate', () => {
  it('shows the sign-in screen and reads nothing when nobody is signed in', async () => {
    auth.value = { ...auth.value, user: null };

    renderGate();

    expect(await screen.findByText('sign-in-screen')).toBeTruthy();
    expect(service.fetchWorkspaceSummary).not.toHaveBeenCalled();
  });

  it('waits for authentication to settle before reading the workspace', async () => {
    auth.value = { ...auth.value, authReady: false };
    service.fetchWorkspaceSummary.mockResolvedValue(workspace);
    const { rerender } = renderGate();
    expect(service.fetchWorkspaceSummary).not.toHaveBeenCalled();

    auth.value = { ...auth.value, authReady: true };
    rerender(<I18nProvider initialLocale="en"><HomeGate /></I18nProvider>);
    expect(await screen.findByText('owner@aqar.dev')).toBeTruthy();
    expect(service.fetchWorkspaceSummary).toHaveBeenCalledTimes(1);
    expect(service.fetchWorkspaceSummary).toHaveBeenCalledWith('owner-1', {
      email: 'owner@aqar.dev', displayName: 'Owner One',
    });
  });

  it('renders the workspace record the API returned for the signed-in user', async () => {
    service.fetchWorkspaceSummary.mockResolvedValue(workspace);

    renderGate();

    expect(await screen.findByText('owner@aqar.dev')).toBeTruthy();
    expect(screen.getByText('Europe/London')).toBeTruthy();
    expect(screen.getByText('100')).toBeTruthy();
    expect(service.fetchWorkspaceSummary).toHaveBeenCalledWith('owner-1', {
      email: 'owner@aqar.dev',
      displayName: 'Owner One',
    });
  });

  it('shows the read failure and reads again when the retry is pressed', async () => {
    service.fetchWorkspaceSummary.mockRejectedValueOnce(new Error('workspace read failed')).mockResolvedValue(workspace);

    renderGate();

    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(screen.queryByText('Europe/London')).toBeNull();

    fireEvent.click(retry);

    await waitFor(() => expect(service.fetchWorkspaceSummary).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Europe/London')).toBeTruthy();
  });
});
