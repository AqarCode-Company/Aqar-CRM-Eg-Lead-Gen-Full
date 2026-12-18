import { useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { Button, FormField, Input } from '../../components/ui/Primitives';
import { Form } from '../../components/ui/Form';

export function LoginScreen() {
  const { signInWithGoogle, signInWithEmail, signingIn, authError } = useAuth();
  const { t, locale, setLocale } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // The provider stores a key for its own refusals; anything else is already a sentence.
  const authMessage = authError?.startsWith('authError.') ? t(authError) : authError;

  return (
    <div className="flex min-h-dvh flex-col justify-between bg-[var(--canvas)] p-6 text-[var(--foreground)]">
      <header className="flex items-center justify-between max-w-5xl w-full mx-auto">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xs flex items-center justify-center text-[var(--accent-text)] font-mono-tech text-sm font-semibold">
            AC
          </div>
          <span className="text-sm font-semibold tracking-tight">{t('app.name')}</span>
        </div>

        <button
          type="button"
          onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
          className="h-9 px-3.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--surface-secondary)] transition-colors duration-150 cursor-pointer"
        >
          {locale === 'ar' ? 'English' : 'العربية'}
        </button>
      </header>

      <main className="max-w-md w-full mx-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)] p-7 space-y-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
            <Lock className="w-3.5 h-3.5 text-[var(--accent-text)]" />
            <span>{t('app.privateWorkspace')}</span>
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--foreground)] text-balance">
            {t('app.signInTitle')}
          </h1>
          <p className="text-sm text-[var(--muted-foreground)] leading-relaxed">
            {t('app.signInSubtitle')}
          </p>
        </div>

        {authMessage && (
          <div role="alert" className="rounded-lg border border-[var(--error)]/40 bg-[var(--error-muted)] p-3 text-xs leading-relaxed text-[var(--error-text)]">
            {authMessage}
          </div>
        )}

        <Button
          onClick={signInWithGoogle}
          loading={signingIn}
          className="w-full"
        >
          {signingIn ? t('app.signingIn') : t('app.signInWithGoogle')}
        </Button>

        {/* The reviewer a Meta review sends here signs in with an address and password made for that
            review. It is a second door, not a replacement: the owner keeps signing in with Google. */}
        <Form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void signInWithEmail(email, password);
          }}
        >
          <div className="flex items-center gap-3 text-2xs text-[var(--muted-foreground)]">
            <span className="h-px flex-1 bg-[var(--border)]" />
            <span>{t('app.orReviewAccount')}</span>
            <span className="h-px flex-1 bg-[var(--border)]" />
          </div>
          <FormField label={t('app.email')}>
            <Input
              type="email"
              autoComplete="username"
              dir="ltr"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </FormField>
          <FormField label={t('app.password')}>
            <Input
              type="password"
              autoComplete="current-password"
              dir="ltr"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </FormField>
          <Button type="submit" loading={signingIn} className="w-full" variant="secondary">
            {t('app.signInWithEmail')}
          </Button>
        </Form>

        <div className="border-t border-[var(--border)] pt-4 flex items-start gap-2.5 text-xs text-[var(--muted-foreground)]">
          <ShieldCheck className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5" />
          <span>{t('app.accessNote')}</span>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-xs text-[var(--muted-foreground)]">
        {t('app.footer')}
      </footer>
    </div>
  );
}
