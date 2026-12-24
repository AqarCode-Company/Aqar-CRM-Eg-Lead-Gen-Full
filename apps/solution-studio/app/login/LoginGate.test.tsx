// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * The public sign-in route.
 *
 * It is the only route in this app that renders outside the authenticated shell, so what it must
 * prove is the boundary itself: no sign-in screen before the session has resolved, the sign-in
 * screen for a resolved signed-out visitor, and a way back into the workspace for a visitor who is
 * already signed in.
 */

const state = vi.hoisted(() => ({ authReady: false, user: null as null | { uid: string } }));
const router = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@aqar/auth', () => ({ useAuth: () => state }));
vi.mock('@aqar/auth/login-screen', () => ({ LoginScreen: () => <div>Sign in form</div> }));
vi.mock('@aqar/ui/primitives', () => ({ LoadingState: () => <div>Resolving session</div> }));

const { LoginGate } = await import('./LoginGate');

afterEach(() => {
  cleanup();
  state.authReady = false;
  state.user = null;
  router.replace.mockReset();
});

describe('the solution studio login route', () => {
  it('does not render the sign-in screen before authentication resolves', () => {
    render(<LoginGate />);

    expect(screen.getByText('Resolving session')).toBeTruthy();
    expect(screen.queryByText('Sign in form')).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('renders the sign-in screen for a resolved signed-out session', () => {
    state.authReady = true;
    render(<LoginGate />);

    expect(screen.getByText('Sign in form')).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('sends an already signed-in visitor into the workspace instead of showing the screen again', async () => {
    state.authReady = true;
    state.user = { uid: 'owner-1' };
    render(<LoginGate />);

    expect(screen.getByText('Resolving session')).toBeTruthy();
    expect(screen.queryByText('Sign in form')).toBeNull();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
  });
});
