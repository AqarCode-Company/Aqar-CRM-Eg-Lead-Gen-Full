// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  fetchWorkspaceTimezone: vi.fn(),
  push: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@aqar/auth', () => ({
  useAuth: () => ({ authReady: true, user: { uid: 'workspace-user' } }),
}));
vi.mock('@aqar/auth/login-screen', () => ({ LoginScreen: () => <p>Sign in</p> }));
vi.mock('@aqar/ui/primitives', () => ({
  ErrorState: ({ message, onRetry }: { message: string; onRetry: () => void }) => (
    <div><p>{message}</p><button onClick={onRetry}>Retry</button></div>
  ),
  LoadingState: () => <p>Loading</p>,
}));
vi.mock('../../../features/activities/ActivitiesView', () => ({
  ActivitiesView: ({ timezone, mode }: { timezone: string; mode: string }) => (
    <p>{mode}:{timezone}</p>
  ),
}));
vi.mock('../../../features/crm/workspaceService', () => ({
  fetchWorkspaceTimezone: mocks.fetchWorkspaceTimezone,
}));

import { ActivitiesGate } from './ActivitiesGate';

// Unmount after each test: work the shell scheduled must not run once the test's window is gone.
afterEach(cleanup);

describe('ActivitiesGate workspace timezone', () => {
  beforeEach(() => {
    mocks.fetchWorkspaceTimezone.mockReset();
    mocks.push.mockReset();
  });

  it('passes the authenticated workspace timezone to activities and follow-ups', async () => {
    mocks.fetchWorkspaceTimezone.mockResolvedValue('Asia/Dubai');

    const { rerender } = render(<ActivitiesGate mode="activities" />);
    expect(await screen.findByText('activities:Asia/Dubai')).toBeTruthy();

    rerender(<ActivitiesGate mode="follow-ups" />);
    await waitFor(() => expect(screen.getByText('follow-ups:Asia/Dubai')).toBeTruthy());
    expect(mocks.fetchWorkspaceTimezone).toHaveBeenCalledWith('workspace-user');
  });
});
