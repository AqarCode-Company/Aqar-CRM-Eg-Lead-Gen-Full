'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { I18nProvider, useI18n } from '@aqar/i18n';
import type { Locale } from '@aqar/i18n';
import { AppShell, ShellLocaleSwitch, shellLabels, shellNavigation } from '@aqar/ui/shell';
import type { AppSlug } from '@aqar/ui/shell';

/**
 * The application's own shell wiring.
 *
 * The navigation is not defined here: `@aqar/ui/shell` holds the product's one navigation - the
 * legacy sidebar's groups, items and order - and each item links to the application that serves
 * it. Signed-out visitors render outside the shell chrome.
 */
const APP: AppSlug = 'commercial-hub';

export function AppShellHost({ children, initialLocale }: { children: React.ReactNode; initialLocale: Locale }) {
  return (
    <I18nProvider initialLocale={initialLocale}>
      <Shell>{children}</Shell>
    </I18nProvider>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const pathname = usePathname() ?? '/';
  const { t } = useI18n();
  if (!user) return <>{children}</>;
  const navGroups = shellNavigation({ currentApp: APP, pathname, t });
  const current = navGroups.flatMap((group) => group.items).find((item) => item.active);
  return (
    <AppShell
      brand={{ name: t('app.name'), tagline: t('app.brandTagline') }}
      navGroups={navGroups}
      title={current?.label ?? t('app.name')}
      labels={shellLabels(t)}
      sidebarActions={<ShellLocaleSwitch />}
      linkComponent={Link}
    >
      {children}
    </AppShell>
  );
}
