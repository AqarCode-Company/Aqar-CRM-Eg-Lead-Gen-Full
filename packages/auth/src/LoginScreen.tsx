'use client';
import { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from './session';
import { useI18n } from '@aqar/i18n';
import { Button, FormField, Input } from '@aqar/ui/primitives';
import { Form } from '@aqar/ui/form';
import { AuthShell } from '@aqar/ui/auth';

/**
 * The sign-in form.
 *
 * It renders inside `AuthShell`, which is the brand, the card and the product line and nothing
 * else: this screen comes before a session exists, so it has no workspace header, sidebar, footer
 * or breadcrumb. Every caller - a `/login` page, a gate that finds no user inside the `(app)`
 * group, the legacy app's own front door - gets the same chrome-free screen from this one file.
 *
 * The markup is composed from the token layer: the card's padding, the gap between the fields, the
 * label-to-input gap, the primary action's padding and the footer's space above it are all named
 * values, and each of the five carries `data-a11y-auth` so the browser audit measures them against
 * the same 4/8/12/16/24/32 scale as the shell. The audit fails a region it cannot find, so the
 * attributes are part of the screen's contract, not decoration.
 *
 * The password reveal sits inside the field, in the room the field's own end padding reserves for
 * it, so the text never runs underneath the control and the field's measured gap is unchanged.
 */
export function LoginScreen() {
  const { signInWithGoogle, signInWithEmail, signingIn, authError } = useAuth();
  const { t, locale, setLocale } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  // The provider stores a key for its own refusals; anything else is already a sentence.
  const authMessage = authError?.startsWith('authError.') ? t(authError) : authError;

  // A refused sign-in never leaves the wrong password sitting in the field: the reader is about to
  // retype it, and a field still holding it invites a second submit of the same wrong value.
  useEffect(() => {
    if (authError) setPassword('');
  }, [authError]);

  return (
    <AuthShell>
      <div className="crm-stack" data-space="relaxed">
        <div className="crm-row text-xs text-[var(--muted-foreground)]" data-wrap="false">
          <Lock className="size-3.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
          <span className="min-w-0 break-words">{t('app.privateWorkspace')}</span>
        </div>
        <h1 className="crm-page-title text-balance">{t('app.signInTitle')}</h1>
        <p className="crm-page-subtitle">{t('app.signInSubtitle')}</p>
      </div>

      {authMessage ? (
        <div role="alert" className="crm-auth-alert">
          {authMessage}
        </div>
      ) : null}

      <Button
        onClick={signInWithGoogle}
        loading={signingIn}
        disabled={signingIn}
        className="w-full"
        data-a11y-auth="submit"
      >
        {signingIn ? t('app.signingIn') : t('app.signInWithGoogle')}
      </Button>

      {/* The reviewer a Meta review sends here signs in with an address and password made for that
          review. It is a second door, not a replacement: the owner keeps signing in with Google. */}
      <Form
        className="crm-auth-form"
        data-a11y-auth="form"
        onSubmit={(event) => {
          event.preventDefault();
          void signInWithEmail(email, password);
        }}
      >
        <div className="crm-auth-divider">
          <span>{t('app.orReviewAccount')}</span>
        </div>
        <FormField label={t('app.email')} data-a11y-auth="field">
          <Input
            type="email"
            autoComplete="username"
            dir="ltr"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={signingIn}
            required
          />
        </FormField>
        <FormField label={t('app.password')} data-a11y-auth="field">
          {/* dir="ltr" on the field, not only on the input: the reveal has to sit at the end of the
              value it reveals, which is the right edge for a Latin password even on an RTL page. */}
          <div className="crm-field-action" dir="ltr">
            <Input
              type={passwordVisible ? 'text' : 'password'}
              autoComplete="current-password"
              dir="ltr"
              // The room the reveal occupies: its width plus its inset, so the value never runs
              // underneath the control. A child selector in the stylesheet loses to the input's
              // own padding utilities, so the field reserves it here.
              className="pe-[var(--space-8)]"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={signingIn}
              required
            />
            {/* A plain button, not the icon-button primitive: that one wraps itself in the tooltip
                shell, whose wrapper takes a place in the field's flow and whose label renders over
                the value. The name lives on the control, where the field can hold it. */}
            <button
              type="button"
              aria-label={passwordVisible ? t('app.hidePassword') : t('app.showPassword')}
              aria-pressed={passwordVisible}
              className="crm-field-action-button"
              onClick={() => setPasswordVisible((visible) => !visible)}
              disabled={signingIn}
            >
              {passwordVisible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </FormField>
        <Button
          type="submit"
          loading={signingIn}
          disabled={signingIn}
          className="w-full"
          variant="secondary"
        >
          {t('app.signInWithEmail')}
        </Button>
      </Form>

      <div className="crm-auth-footer" data-a11y-auth="footer">
        <ShieldCheck className="size-4 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
        <span>{t('app.accessNote')}</span>
      </div>
    </AuthShell>
  );
}
