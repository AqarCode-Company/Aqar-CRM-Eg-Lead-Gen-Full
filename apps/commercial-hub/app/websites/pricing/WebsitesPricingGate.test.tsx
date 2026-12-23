import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ authReady: false, user: null as null | { uid: string } }));
const getDoc = vi.hoisted(() => vi.fn());
vi.mock('@aqar/auth', () => ({ useAuth: () => state }));
vi.mock('@aqar/auth/login-screen', () => ({ LoginScreen: () => <div>Sign in required</div> }));
vi.mock('@aqar/api-client', () => ({
  collection: vi.fn(() => ({})),
  doc: vi.fn(() => ({})),
  getDoc,
}));
vi.mock('../../../features/websites/WebsitePricing', () => ({
  WebsitePricing: ({ timezone }: { timezone: string }) => <div>Pricing timezone: {timezone}</div>,
}));

import { WebsitesPricingGate } from './WebsitesPricingGate';

afterEach(() => {
  cleanup();
  state.authReady = false;
  state.user = null;
  getDoc.mockReset();
});

describe('Commercial Hub pricing route', () => {
  it('requires an authenticated session', () => {
    state.authReady = true;
    render(<WebsitesPricingGate />);
    expect(screen.getByText('Sign in required')).toBeTruthy();
  });

  it('loads the saved workspace timezone for pricing history', async () => {
    state.authReady = true;
    state.user = { uid: 'user-1' };
    getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ timezone: 'Africa/Cairo' }),
    });
    render(<WebsitesPricingGate />);
    expect(await screen.findByText('Pricing timezone: Africa/Cairo')).toBeTruthy();
  });
});
