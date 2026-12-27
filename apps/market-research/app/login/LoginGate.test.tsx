import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ authReady: false, user: null as null | { uid: string } }));
const router = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@aqar/auth', () => ({ useAuth: () => state }));
vi.mock('@aqar/auth/login-screen', () => ({ LoginScreen: () => <div>Sign in form</div> }));
vi.mock('@aqar/ui/primitives', () => ({ LoadingState: () => <div>Resolving session</div> }));

import { LoginGate } from './LoginGate';

afterEach(() => {
  cleanup();
  state.authReady = false;
  state.user = null;
  router.replace.mockReset();
});

describe('Market Research login route', () => {
  it('does not render the login form before authentication resolves', () => {
    render(<LoginGate />);
    expect(screen.getByText('Resolving session')).toBeTruthy();
    expect(screen.queryByText('Sign in form')).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('renders the login form only for a resolved signed-out session', () => {
    state.authReady = true;
    render(<LoginGate />);
    expect(screen.getByText('Sign in form')).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('keeps a loading state while redirecting a resolved signed-in session', async () => {
    state.authReady = true;
    state.user = { uid: 'user-1' };
    render(<LoginGate />);
    expect(screen.getByText('Resolving session')).toBeTruthy();
    expect(screen.queryByText('Sign in form')).toBeNull();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/competitors'));
  });
});
