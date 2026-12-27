import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ authReady: false, user: null as null | { uid: string } }));
const getDoc = vi.hoisted(() => vi.fn());
const pricingCalls = vi.hoisted(() => [] as string[]);
vi.mock('@aqar/auth', () => ({ useAuth: () => state }));
vi.mock('@aqar/auth/login-screen', () => ({ LoginScreen: () => <div>Sign in required</div> }));
vi.mock('@aqar/api-client', () => ({
  collection: vi.fn(() => ({})),
  doc: vi.fn(() => ({})),
  getDoc,
}));
vi.mock('../../../../features/websites/WebsitePricing', () => ({
  WebsitePricing: ({ timezone }: { timezone: string }) => {
    pricingCalls.push(timezone);
    return <div>Pricing timezone: {timezone}</div>;
  },
}));

import { WebsitesPricingGate } from './WebsitesPricingGate';

afterEach(() => {
  cleanup();
  state.authReady = false;
  state.user = null;
  getDoc.mockReset();
  pricingCalls.length = 0;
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

  it('falls back to the documented default when the saved timezone is not one Intl knows', async () => {
    state.authReady = true;
    state.user = { uid: 'user-1' };
    getDoc.mockResolvedValue({ exists: () => true, data: () => ({ timezone: 'Mars/Olympus' }) });
    render(<WebsitesPricingGate />);
    expect(await screen.findByText('Pricing timezone: Africa/Cairo')).toBeTruthy();
  });

  it('never renders the previous account timezone after switching accounts', async () => {
    state.authReady = true;
    state.user = { uid: 'user-1' };
    getDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ timezone: 'Africa/Cairo' }),
    });
    const { rerender } = render(<WebsitesPricingGate />);
    expect(await screen.findByText('Pricing timezone: Africa/Cairo')).toBeTruthy();

    let resolveNext: (value: unknown) => void = () => {};
    getDoc.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveNext = resolve;
        }),
    );
    pricingCalls.length = 0;
    state.user = { uid: 'user-2' };
    rerender(<WebsitesPricingGate />);
    // Every render during the switch must avoid the previous account's zone.
    expect(pricingCalls).not.toContain('Africa/Cairo');

    resolveNext({ exists: () => true, data: () => ({ timezone: 'Asia/Riyadh' }) });
    expect(await screen.findByText('Pricing timezone: Asia/Riyadh')).toBeTruthy();
  });
});
