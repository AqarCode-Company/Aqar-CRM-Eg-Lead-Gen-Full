'use client';
import { useState } from 'react';
import { ArrowLeft, MailCheck } from 'lucide-react';
import { useAuth } from './session';
import { useI18n } from '@aqar/i18n';
import { Button, FormField, Input } from '@aqar/ui/primitives';
import { Form } from '@aqar/ui/form';
import { AuthShell } from '@aqar/ui/auth';

/** The provider's refusal keys, said in this screen's words rather than the sign-in screen's. */
const RESET_ERROR_KEYS: Record<string, string> = {
  'authError.notConfigured': 'resetError.notConfigured',
  'authError.invalidEmail': 'resetError.invalidEmail',
  'authError.tooManyAttempts': 'resetError.tooManyAttempts',
  'authError.generic': 'resetError.generic',
};

/**
 * Requesting a password reset.
 *
 * It renders inside `AuthShell` for the same reason the sign-in screen does: this is the public
 * side of the door, so it has one main landmark, the brand and the card, and none of the workspace
 * chrome.
 *
 * The success state says "if that address has an account" and echoes the address back, because the
 * provider accepts an unknown address exactly like a real one (enumeration protection), so a screen
 * that said "we sent it to you" would be claiming something it cannot know. The error state comes
 * from the provider through the same keys the sign-in screen uses, so a malformed address, a rate
 * limit and an unknown failure each get their own sentence.
 */
export function ResetPasswordScreen({
  /** Where the way back to sign-in points. The route differs per application (`/login`, `/sign-in`). */
  signInHref = '/login',
}: {
  signInHref?: string;
} = {}) {
  const { sendPasswordReset, signingIn, authError } = useAuth();
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  // The provider records the same keys for every screen that calls it, but the words are not the
  // same words: "I can't sign in" is wrong on a screen whose whole job is sending a link. So the
  // keys are mapped into this screen's own namespace, and an unmapped one falls back to its generic.
  const message = authError
    ? authError.startsWith('authError.')
      ? t(RESET_ERROR_KEYS[authError] ?? 'resetError.generic')
      : authError
    : null;

  if (sentTo) {
    return (
      <AuthShell>
        <div className="crm-stack" data-space="relaxed">
          <div className="crm-row text-xs text-[var(--muted-foreground)]" data-wrap="false">
            <MailCheck className="size-3.5 shrink-0 text-[var(--accent-text)]" aria-hidden="true" />
            <span className="min-w-0 break-words">{t('app.privateWorkspace')}</span>
          </div>
          <h1 className="crm-page-title text-balance">{t('app.resetSentTitle')}</h1>
          <p className="crm-page-subtitle">{t('app.resetSentBody')}</p>
          <p className="crm-reset-address" dir="ltr">
            {sentTo}
          </p>
        </div>
        <a className="crm-auth-back" href={signInHref} data-a11y-auth="footer">
          <ArrowLeft className="size-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
          <span>{t('app.resetBackToSignIn')}</span>
        </a>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div className="crm-stack" data-space="relaxed">
        <h1 className="crm-page-title text-balance">{t('app.resetTitle')}</h1>
        <p className="crm-page-subtitle">{t('app.resetSubtitle')}</p>
      </div>

      {message ? (
        <div role="alert" className="crm-auth-alert">
          {message}
        </div>
      ) : null}

      <Form
        className="crm-auth-form"
        data-a11y-auth="form"
        onSubmit={(event) => {
          event.preventDefault();
          const address = email.trim();
          void sendPasswordReset(address)
            .then((accepted) => {
              // `false` means the runtime is not configured: nothing was sent, so the success
              // state would be a claim the screen cannot make. The alert already says why.
              if (accepted) setSentTo(address);
            })
            .catch(() => {
              /* the provider's message is already in the alert */
            });
        }}
      >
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
        <Button type="submit" loading={signingIn} disabled={signingIn} className="w-full" data-a11y-auth="submit">
          {signingIn ? t('app.sending') : t('app.resetSend')}
        </Button>
      </Form>

      <a className="crm-auth-back" href={signInHref} data-a11y-auth="footer">
        <ArrowLeft className="size-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
        <span>{t('app.resetBackToSignIn')}</span>
      </a>
    </AuthShell>
  );
}
