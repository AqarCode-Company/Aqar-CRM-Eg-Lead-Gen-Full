import { Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { Button } from '../../components/ui/Primitives';

export function LoginScreen() {
  const { signInWithGoogle, signingIn, authError } = useAuth();
  const { t, locale, setLocale } = useI18n();

  return (
    <div className="min-h-screen bg-[var(--canvas)] text-[var(--foreground)] flex flex-col justify-between p-6">
      <div className="flex items-center justify-between max-w-5xl w-full mx-auto">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xs flex items-center justify-center text-[var(--accent)] font-mono-tech text-sm font-semibold">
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
      </div>

      <div className="max-w-md w-full mx-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)] p-7 space-y-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
            <Lock className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>{t('app.privateWorkspace')}</span>
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--foreground)] text-balance">
            {t('app.signInTitle')}
          </h1>
          <p className="text-sm text-[var(--muted-foreground)] leading-relaxed">
            {t('app.signInSubtitle')}
          </p>
        </div>

        {authError && (
          <div className="rounded-lg border border-[var(--error)]/40 bg-[var(--error-muted)] p-3 text-xs text-[var(--error)]">
            {authError}
          </div>
        )}

        <Button
          onClick={signInWithGoogle}
          loading={signingIn}
          className="w-full"
        >
          {signingIn ? t('app.signingIn') : t('app.signInWithGoogle')}
        </Button>

        <div className="border-t border-[var(--border)] pt-4 flex items-start gap-2.5 text-xs text-[var(--muted-foreground)]">
          <ShieldCheck className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
          <span>{t('app.accessNote')}</span>
        </div>
      </div>

      <footer className="max-w-5xl w-full mx-auto text-center text-xs text-[var(--muted-foreground)]">
        AqarCode CRM · Firebase Firestore & Auth
      </footer>
    </div>
  );
}
