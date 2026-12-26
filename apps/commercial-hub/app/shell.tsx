'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoadingState } from '@aqar/ui/primitives';
import { I18nProvider, useI18n } from '@aqar/i18n';
import type { Locale } from '@aqar/i18n';
import { AppShell, SignedOutFrame, shellLabels, shellNavigation } from '@aqar/ui/shell';
import type { AppSlug } from '@aqar/ui/shell';

/**
 * The application's own shell wiring.
 *
 * The navigation is not defined here: `@aqar/ui/shell` holds the product's one navigation - the
 * legacy sidebar's groups, items and order - and each item links to the application that serves
 * it. Signed-out visitors render outside the shell chrome.
 */
const APP: AppSlug = 'commercial-hub';

export function AppShellHost({
  children,
  initialLocale,
  initialTheme,
}: {
  children: React.ReactNode;
  initialLocale: Locale;
  initialTheme?: 'light' | 'dark';
}) {
  return (
    <I18nProvider initialLocale={initialLocale}>
      <Shell initialTheme={initialTheme}>{children}</Shell>
    </I18nProvider>
  );
}

function Shell({ children, initialTheme }: { children: React.ReactNode; initialTheme?: 'light' | 'dark' }) {
  const pathname = usePathname() ?? '/';
  const { t } = useI18n();
  const { authReady, user, signOut } = useAuth();
  const navGroups = shellNavigation({ currentApp: APP, pathname, t });
  const current = navGroups.flatMap((group) => group.items).find((item) => item.active);

  // Keep the shell mounted while Firebase resolves so signed-in visitors do not see a chrome
  // layout shift. Only strip it after auth confirms that the visitor is signed out.
  if (authReady && !user) return <SignedOutFrame>{children}</SignedOutFrame>;

  return (
    <AppShell
      initialTheme={initialTheme}
      brand={{ name: t('app.name'), tagline: t('app.brandTagline') }}
      navGroups={navGroups}
      title={current?.label ?? t('app.name')}
      labels={shellLabels(t)}
      owner={{ name: user?.displayName || t('nav.ownerFallback'), detail: user?.email ?? undefined }}
      onSignOut={() => void signOut()}
      linkComponent={Link}
    >
      {authReady ? children : <LoadingState rows={6} />}
    </AppShell>
  );
}
