'use client';
import { Languages } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { Tooltip } from '../Tooltip';

/**
 * The language control in the sidebar footer.
 *
 * It is part of the shell because every application has it and each one was writing its own: the
 * legacy shell had it in the sidebar, and Venture Studio had a second copy inside its home card.
 * One control, in the one place the shell keeps the account controls.
 */
export function ShellLocaleSwitch({ variant = 'sidebar' }: { variant?: 'sidebar' | 'plain' } = {}) {
  const { t, locale, setLocale } = useI18n();
  const next = locale === 'ar' ? 'en' : 'ar';
  const label = `${next.toUpperCase()} — ${locale === 'ar' ? t('app.switchToEnglish') : t('app.switchToArabic')}`;
  // The sign-in screen is outside the workspace chrome, so it takes the control without the
  // sidebar's full-width shape: the same wording, the same aria-label, one line of text.
  if (variant === 'plain') {
    return (
      <button
        type="button"
        onClick={() => setLocale(next)}
        aria-label={label}
        className="shrink-0 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-2xs font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--surface-secondary)] hover:text-[var(--foreground)]"
      >
        {locale === 'ar' ? 'English' : 'العربية'}
      </button>
    );
  }
  return (
    <Tooltip label={locale === 'ar' ? t('app.switchToEnglish') : t('app.switchToArabic')} side="top">
      <button
        type="button"
        onClick={() => setLocale(next)}
        data-shell-control="locale"
        aria-label={label}
        className="flex h-8 flex-1 items-center justify-center gap-2 rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] px-3 text-2xs font-semibold text-[var(--muted-foreground)] transition-all hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)]"
      >
        <Languages className="size-4 shrink-0" />
        <span className="font-mono uppercase">{next}</span>
      </button>
    </Tooltip>
  );
}
