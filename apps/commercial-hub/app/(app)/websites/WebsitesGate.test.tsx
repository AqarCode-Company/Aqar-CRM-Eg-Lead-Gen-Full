import { cleanup, render, screen, vi } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

const state = vi.hoisted(() => ({ authReady: false, user: null as null | { uid: string } }));
vi.mock('@aqar/auth', () => ({ useAuth: () => state }));
vi.mock('@aqar/auth/login-screen', () => ({ LoginScreen: () => <div>Sign in required</div> }));
vi.mock('@aqar/ui/primitives', () => ({ LoadingState: () => <div>Resolving session</div> }));
vi.mock('../../../features/websites/WebsitesLanding', () => ({
  WebsitesLanding: () => <div>Website delivery kit</div>,
}));

import { WebsitesGate } from './WebsitesGate';

afterEach(() => {
  cleanup();
  state.authReady = false;
  state.user = null;
});

describe('Commercial Hub websites route', () => {
  it('keeps a loading state while authentication resolves', () => {
    render(<WebsitesGate />);
    expect(screen.getByText('Resolving session')).toBeTruthy();
    expect(screen.queryByText('Sign in required')).toBeNull();
    expect(screen.queryByText('Website delivery kit')).toBeNull();
  });

  it('shows sign-in when the session is ready without a user', () => {
    state.authReady = true;
    render(<WebsitesGate />);
    expect(screen.getByText('Sign in required')).toBeTruthy();
  });

  it('renders the existing website delivery workflow for an authenticated user', () => {
    state.authReady = true;
    state.user = { uid: 'user-1' };
    render(<WebsitesGate />);
    expect(screen.getByText('Website delivery kit')).toBeTruthy();
  });
});
