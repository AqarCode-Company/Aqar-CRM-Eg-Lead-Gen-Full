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
export function ShellLocaleSwitch() {
  const { t, locale, setLocale } = useI18n();
  const next = locale === 'ar' ? 'en' : 'ar';
  return (
    <Tooltip label={locale === 'ar' ? t('app.switchToEnglish') : t('app.switchToArabic')} side="top">
      <button
        type="button"
        onClick={() => setLocale(next)}
        aria-label={`${next.toUpperCase()} — ${locale === 'ar' ? t('app.switchToEnglish') : t('app.switchToArabic')}`}
        className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] px-2.5 text-2xs font-semibold text-[var(--muted-foreground)] transition-all hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)]"
      >
        <Languages className="size-3.5 shrink-0" />
        <span className="font-mono uppercase">{next}</span>
      </button>
    </Tooltip>
  );
}
