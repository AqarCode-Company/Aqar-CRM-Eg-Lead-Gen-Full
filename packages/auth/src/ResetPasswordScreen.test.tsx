// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@aqar/i18n';

const auth = vi.hoisted(() => ({
  sendPasswordReset: vi.fn(async (_email: string) => true),
  signingIn: false,
  authError: null as string | null,
}));

vi.mock('./session', () => ({ useAuth: () => auth }));

const { ResetPasswordScreen } = await import('./ResetPasswordScreen');

function renderScreen(signInHref?: string) {
  return render(
    <I18nProvider>
      <ResetPasswordScreen signInHref={signInHref} />
    </I18nProvider>,
  );
}

describe('@aqar/auth ResetPasswordScreen', () => {
  beforeEach(() => {
    auth.sendPasswordReset.mockClear();
    auth.signingIn = false;
    auth.authError = null;
  });

  afterEach(cleanup);

  it('asks the provider for a reset with the address as typed, trimmed', async () => {
    renderScreen();

    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), { target: { value: '  mostafa@example.com ' } });
    fireEvent.submit(screen.getByRole('button', { name: 'أرسل رابط إعادة التعيين' }).closest('form') as HTMLFormElement);

    await waitFor(() => expect(auth.sendPasswordReset).toHaveBeenCalledWith('mostafa@example.com'));
  });

  it('confirms without claiming the address exists, and echoes it back', async () => {
    renderScreen();

    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), { target: { value: 'mostafa@example.com' } });
    fireEvent.submit(screen.getByRole('button', { name: 'أرسل رابط إعادة التعيين' }).closest('form') as HTMLFormElement);

    // The wording says "if that address has an account" - the provider accepts an unknown address
    // exactly like a real one, so the screen must not confirm that one exists.
    expect(await screen.findByRole('heading', { name: 'تحقق من بريدك' })).toBeTruthy();
    expect(screen.getByText('إن كان لهذا البريد حساب، فسيصلك رابط لإعادة تعيين كلمة السر على العنوان:')).toBeTruthy();
    expect(screen.getByText('mostafa@example.com')).toBeTruthy();
    // The form is gone: a second submit would be a second email.
    expect(screen.queryByRole('button', { name: 'أرسل رابط إعادة التعيين' })).toBeNull();
  });

  it('says the runtime is not set up in its own words when nothing can be sent', async () => {
    auth.sendPasswordReset.mockResolvedValueOnce(false);
    auth.authError = 'authError.notConfigured';
    renderScreen();

    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), { target: { value: 'mostafa@example.com' } });
    fireEvent.submit(screen.getByRole('button', { name: 'أرسل رابط إعادة التعيين' }).closest('form') as HTMLFormElement);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('إرسال رابط إعادة التعيين غير متاح');
    // "I can't sign in" is the wrong sentence on a screen whose job is sending a link.
    expect(alert.textContent).not.toContain('أسجّل دخول');
  });

  it('words a provider refusal instead of showing the key, and keeps the form', async () => {
    auth.sendPasswordReset.mockRejectedValueOnce(new Error('invalid-email'));
    auth.authError = 'authError.invalidEmail';
    renderScreen();

    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), { target: { value: 'not-an-address' } });
    fireEvent.submit(screen.getByRole('button', { name: 'أرسل رابط إعادة التعيين' }).closest('form') as HTMLFormElement);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).not.toContain('authError.invalidEmail');
    expect(alert.textContent).toContain('صيغة البريد الإلكتروني غير صحيحة');
    expect(alert.textContent).not.toContain('أسجّل دخول');
    expect(screen.getByRole('button', { name: 'أرسل رابط إعادة التعيين' })).toBeTruthy();
  });

  it('does not claim success when nothing was sent', async () => {
    // An unconfigured runtime resolves false: the screen must keep the form and leave the reason to
    // the alert, rather than telling the reader to check an inbox nothing was sent to.
    auth.sendPasswordReset.mockResolvedValueOnce(false);
    auth.authError = 'authError.notConfigured';
    renderScreen();

    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), { target: { value: 'mostafa@example.com' } });
    fireEvent.submit(screen.getByRole('button', { name: 'أرسل رابط إعادة التعيين' }).closest('form') as HTMLFormElement);

    await waitFor(() => expect(auth.sendPasswordReset).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: 'تحقق من بريدك' })).toBeNull();
    expect(screen.getByRole('button', { name: 'أرسل رابط إعادة التعيين' })).toBeTruthy();
  });

  it('points the way back at the application it was rendered in', () => {
    renderScreen('/sign-in');

    expect(screen.getByRole('link', { name: 'العودة لتسجيل الدخول' }).getAttribute('href')).toBe('/sign-in');
  });

  it('renders exactly one main landmark, like the sign-in screen', () => {
    const { container } = renderScreen();

    const mains = container.querySelectorAll('main');
    expect(mains).toHaveLength(1);
    expect(mains[0].querySelector('[data-a11y-auth="card"]')).not.toBeNull();
    expect(mains[0].querySelector('[data-a11y-auth="form"]')).not.toBeNull();
    expect(mains[0].querySelector('[data-a11y-auth="submit"]')).not.toBeNull();
    expect(mains[0].querySelector('[data-a11y-auth="footer"]')).not.toBeNull();
  });
});
