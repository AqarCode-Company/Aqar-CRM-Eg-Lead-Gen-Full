'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Plus } from 'lucide-react';
import { I18nProvider, useI18n } from '@aqar/i18n';
import type { Locale } from '@aqar/i18n';
import { AppShell, ShellLocaleSwitch, shellLabels, shellNavigation } from '@aqar/ui/shell';
import type { AppSlug } from '@aqar/ui/shell';
import { useQuickAdd } from './quick-add';

/**
 * The application's own shell wiring.
 *
 * The navigation is not defined here: `@aqar/ui/shell` holds the product's one navigation - the
 * legacy sidebar's groups, items and order - and each item links to the application that serves
 * it. This file says which application is rendering, so the shell can mark the page the reader is
 * on and send every other item to the application that owns it.
 *
 * The header's primary action is quick add. It lives here rather than on a page because the legacy
 * header carries it on every route: a call does not wait for the operator to navigate first. The
 * dialog itself is hosted by `QuickAddProvider` in `providers.tsx`, above this shell, so the
 * dashboard can open the same one the header does.
 */
const APP: AppSlug = 'crm-sales';

export function AppShellHost({ children, initialLocale }: { children: React.ReactNode; initialLocale: Locale }) {
  return (
    <I18nProvider initialLocale={initialLocale}>
      <Shell>{children}</Shell>
    </I18nProvider>
  );
}

function QuickAddButton() {
  const quickAdd = useQuickAdd();
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={() => void quickAdd?.openQuickAdd()}
      aria-label={t('nav.quickAdd')}
      className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-3 py-2 text-sm font-medium text-[var(--primary-foreground)] shadow-sm transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
    >
      <Plus className="size-4" />
      <span className="hidden sm:inline">{t('nav.quickAdd')}</span>
    </button>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '/';
  const { t } = useI18n();
  const navGroups = shellNavigation({ currentApp: APP, pathname, t });
  const current = navGroups.flatMap((group) => group.items).find((item) => item.active);
  return (
    <AppShell
      brand={{ name: t('app.name'), tagline: t('app.brandTagline') }}
      navGroups={navGroups}
      title={current?.label ?? t('app.name')}
      labels={shellLabels(t)}
      headerActions={<QuickAddButton />}
      sidebarActions={<ShellLocaleSwitch />}
      linkComponent={Link}
    >
      {children}
    </AppShell>
  );
}
