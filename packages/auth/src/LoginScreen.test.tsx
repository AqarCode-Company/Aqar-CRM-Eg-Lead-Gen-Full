// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';

const auth = vi.hoisted(() => ({
  signInWithGoogle: vi.fn(async () => {}),
  signInWithEmail: vi.fn(async () => {}),
  signingIn: false,
  authError: null as string | null,
  // The screen holds the Google button until the redirect check of a previous trip has settled;
  // every test that is not about that wait starts from the settled state.
  redirectChecked: true,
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

  it('renders the Arabic sign-in screen with named email and password controls', () => {
    render(<I18nProvider><LoginScreen /></I18nProvider>);
    expect(screen.getByRole('heading', { name: 'تسجيل الدخول إلى AqarCode CRM' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'الدخول عبر حساب Google' })).toBeTruthy();
    expect(screen.getByLabelText('البريد الإلكتروني')).toBeTruthy();
    expect(screen.getByLabelText('كلمة السر', { selector: 'input' })).toBeTruthy();
  });

  it('starts Google sign-in from the primary button', () => {
    render(<I18nProvider><LoginScreen /></I18nProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'الدخول عبر حساب Google' }));
    expect(auth.signInWithGoogle).toHaveBeenCalledTimes(1);
  });

  it('holds the Google button until the redirect check has settled', () => {
    auth.redirectChecked = false;
    render(<I18nProvider><LoginScreen /></I18nProvider>);
    const button = screen.getByRole('button', { name: 'الدخول عبر حساب Google' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    auth.redirectChecked = true;
  });

  it('reveals and re-hides the password, renaming the control with its state', () => {
    const { container } = render(<I18nProvider><LoginScreen /></I18nProvider>);
    const field = container.querySelector('input[autocomplete="current-password"]') as HTMLInputElement;
    expect(field.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'إظهار كلمة السر' }));
    expect(field.type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'إخفاء كلمة السر' }));
    expect(field.type).toBe('password');
  });

  it('keeps the reveal inside the field the audit measures', () => {
    const { container } = render(<I18nProvider><LoginScreen /></I18nProvider>);
    const wrapper = container.querySelector('.crm-field-action');
    expect(wrapper).not.toBeNull();
    expect(wrapper?.querySelector('input')).not.toBeNull();
    expect(wrapper?.querySelector('.crm-field-action-button')).not.toBeNull();
    expect(wrapper?.closest('[data-a11y-auth="field"]')).not.toBeNull();
  });

  it('disables the form while a sign-in is running', () => {
    auth.signingIn = true;
    const { container } = render(<I18nProvider><LoginScreen /></I18nProvider>);
    const email = container.querySelector('input[autocomplete="username"]') as HTMLInputElement;
    const password = container.querySelector('input[autocomplete="current-password"]') as HTMLInputElement;
    expect(email.disabled).toBe(true);
    expect(password.disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'إظهار كلمة السر' })).toHaveProperty('disabled', true);
    auth.signingIn = false;
  });

  it('words a provider refusal key in Arabic instead of showing the key', () => {
    auth.authError = 'authError.generic';
    render(<I18nProvider><LoginScreen /></I18nProvider>);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).not.toContain('authError.generic');
    expect((alert.textContent ?? '').length).toBeGreaterThan(10);
  });
});
