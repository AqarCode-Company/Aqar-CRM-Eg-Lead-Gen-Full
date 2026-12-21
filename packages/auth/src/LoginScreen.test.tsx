// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';

const auth = vi.hoisted(() => ({
  signInWithGoogle: vi.fn(async () => {}),
  signInWithEmail: vi.fn(async () => {}),
  signingIn: false,
  authError: null as string | null,
}));

vi.mock('./session', () => ({ useAuth: () => auth }));

const { LoginScreen } = await import('./LoginScreen');

describe('@aqar/auth LoginScreen', () => {
  beforeEach(() => {
    auth.signInWithGoogle.mockClear();
    auth.signInWithEmail.mockClear();
    auth.authError = null;
  });

  afterEach(cleanup);

  it('renders the Arabic sign-in screen by default', () => {
    render(
      <I18nProvider>
        <LoginScreen />
      </I18nProvider>,
    );
    expect(screen.getByRole('heading', { name: 'تسجيل الدخول إلى AqarCode CRM' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'الدخول عبر حساب Google' })).toBeTruthy();
    expect(document.querySelector('input[type="email"]')).toBeTruthy();
    expect(document.querySelector('input[type="password"]')).toBeTruthy();
  });

  it('starts Google sign-in from the primary button', () => {
    render(
      <I18nProvider>
        <LoginScreen />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'الدخول عبر حساب Google' }));
    expect(auth.signInWithGoogle).toHaveBeenCalledTimes(1);
  });

  it('words a provider refusal key in Arabic instead of showing the key', () => {
    auth.authError = 'authError.generic';
    render(
      <I18nProvider>
        <LoginScreen />
      </I18nProvider>,
    );
    const alert = screen.getByRole('alert');
    expect(alert.textContent).not.toContain('authError.generic');
    expect((alert.textContent ?? '').length).toBeGreaterThan(10);
  });
});
