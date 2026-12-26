'use client';
import { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from './session';
import { useI18n } from '@aqar/i18n';
import { Button, FormField, Input } from '@aqar/ui/primitives';
import { Form } from '@aqar/ui/form';
import { AuthShell } from '@aqar/ui/auth';

export function LoginScreen() {
  const { signInWithGoogle, signInWithEmail, signingIn, authError, redirectChecked } = useAuth();
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const authMessage = authError?.startsWith('authError.') ? t(authError) : authError;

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

      {authMessage ? <div role="alert" className="crm-auth-alert">{authMessage}</div> : null}

      <Button
        onClick={signInWithGoogle}
        loading={signingIn}
        // Disabled until the redirect check of the previous trip has settled: a popup started
        // before it is torn down by that check, and the person is told they closed the window.
        disabled={signingIn || !redirectChecked}
        // The label is Arabic and long, and the button is as wide as the card. A nowrap label runs
        // out of the pill and is clipped at the edge; this lets it wrap inside the button and the
        // button grow to hold it, in either direction.
        className="w-full h-auto min-h-10 min-w-0 py-[var(--space-2)] text-center leading-snug"
        // The primitive sets `whitespace-nowrap` on every button; a utility in the same group does
        // not reliably beat it, and the label has to wrap for a long one to stay inside the pill.
        style={{ whiteSpace: 'normal', wordBreak: 'break-word' }}
        data-a11y-auth="submit"
      >
        {signingIn ? t('app.signingIn') : t('app.signInWithGoogle')}
      </Button>

      <Form
        className="crm-auth-form"
        data-a11y-auth="form"
        onSubmit={(event) => {
          event.preventDefault();
          void signInWithEmail(email, password);
        }}
      >
        <div className="crm-auth-divider"><span>{t('app.orReviewAccount')}</span></div>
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
          <div className="crm-field-action" dir="ltr">
            <Input
              type={passwordVisible ? 'text' : 'password'}
              autoComplete="current-password"
              dir="ltr"
              className="pe-[var(--space-8)]"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={signingIn}
              required
            />
            <button
              type="button"
              aria-label={passwordVisible ? t('app.hidePassword') : t('app.showPassword')}
              className="crm-field-action-button"
              onClick={() => setPasswordVisible((visible) => !visible)}
              disabled={signingIn}
            >
              {passwordVisible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </FormField>
        {/* The route is the same in every application, so the shared screen can link to it. */}
        <a className="crm-auth-back" href="/reset-password">
          {t('app.forgotPassword')}
        </a>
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
