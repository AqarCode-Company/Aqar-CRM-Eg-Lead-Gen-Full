import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';

const auth = vi.hoisted(() => ({
  authReady: true,
  authConfigured: true,
  user: null as null | { uid: string; displayName: string; email: string },
}));
vi.mock('@aqar/auth', () => ({ useAuth: () => auth }));
vi.mock('@aqar/auth/login-screen', () => ({ LoginScreen: () => <div>Sign in form</div> }));

import { HomeGate } from './HomeGate';

const home = () => render(<I18nProvider initialLocale="en"><HomeGate /></I18nProvider>);

afterEach(() => {
  cleanup();
  auth.authConfigured = true;
  auth.user = null;
});

describe('Venture Studio home', () => {
  it('leads a signed-in reader to both screens the application owns', () => {
    auth.user = { uid: 'u1', displayName: 'Owner', email: 'owner@example.com' };
    home();
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/ideas', '/opportunity-discovery']);
    expect(screen.getByText('Owner')).toBeTruthy();
  });

  it('shows the sign-in form to a signed-out visitor, with no links behind it', () => {
    home();
    expect(screen.getByText('Sign in form')).toBeTruthy();
    expect(screen.queryAllByRole('link')).toEqual([]);
  });
});
