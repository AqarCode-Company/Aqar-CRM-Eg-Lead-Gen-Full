'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { I18nProvider, useI18n } from '@aqar/i18n';
import type { Locale } from '@aqar/i18n';
import { useAuth } from '@aqar/auth';
import { AppShell, SignedOutFrame, shellLabels, shellNavigation } from '@aqar/ui/shell';
import type { AppSlug } from '@aqar/ui/shell';

/**
 * The application's own shell wiring.
 *
 * The navigation is not defined here: `@aqar/ui/shell` holds the product's one navigation - the
 * legacy sidebar's groups, items and order - and each item links to the application that serves
 * it. This file says which application is rendering, so the shell can mark the page the reader is
 * on and send every other item to the application that owns it.
 */
const APP: AppSlug = 'growth-operations';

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
  // The shell is the product's chrome, and a visitor who has not signed in has not earned it. The
  // routes inside this group render their own login screen when there is no user, so the shell
  // steps out of the way and lets that screen be the whole page.
  const { authReady, user, signOut } = useAuth();
  const navGroups = shellNavigation({ currentApp: APP, pathname, t });
  const current = navGroups.flatMap((group) => group.items).find((item) => item.active);
  if (!authReady || !user) return <SignedOutFrame>{children}</SignedOutFrame>;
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
      {children}
    </AppShell>
  );
}
