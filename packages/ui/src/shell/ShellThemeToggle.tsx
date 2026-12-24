'use client';
import { Moon, Sun } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { Tooltip } from '../Tooltip';
import { useTheme } from './useTheme';
import type { ThemeMode } from './theme';

/**
 * The theme control in the header.
 *
 * It was the legacy shell's (its header actions, lines 354-363): the same bordered icon button,
 * the same Sun when the page is dark and Moon when it is light, the same two labels. It lives in
 * the shell because every application has both palettes and the switch belongs to the chrome, not
 * to a screen - and because no application had it at all.
 */
export function ShellThemeToggle({ initialTheme }: { initialTheme?: ThemeMode } = {}) {
  const { t } = useI18n();
  const { theme, toggle } = useTheme(initialTheme);
  const label = theme === 'dark' ? t('app.switchToLight') : t('app.switchToDark');
  return (
    <Tooltip label={label}>
      <button
        type="button"
        onClick={toggle}
        aria-label={label}
        data-shell-control="theme"
        className="grid size-8 place-items-center rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] text-[var(--muted-foreground)] transition-all hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)]"
      >
        {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
      </button>
    </Tooltip>
  );
}
