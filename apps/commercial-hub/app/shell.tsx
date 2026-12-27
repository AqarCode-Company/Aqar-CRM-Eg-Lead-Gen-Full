'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { fetchScopeOptions, fetchWorkspaceReminders, searchGlobalRecords } from '@aqar/api-client';
import { useAuth } from '@aqar/auth';
import { LoadingState } from '@aqar/ui/primitives';
import { useI18n } from '@aqar/i18n';
import { AppShell, SignedOutFrame, shellLabels, shellNavigation, useWorkspaceHeader } from '@aqar/ui/shell';
import type { AppSlug } from '@aqar/ui/shell';

/**
 * The application's own shell wiring.
 *
 * The navigation is not defined here: `@aqar/ui/shell` holds the product's one navigation - its
 * groups, items and order - and each item links to the application that serves
 * it. Signed-out visitors render outside the shell chrome.
 */
const APP: AppSlug = 'commercial-hub';

export function AppShellHost({ children, initialTheme }: { children: React.ReactNode; initialTheme?: 'light' | 'dark' }) {
  const pathname = usePathname() ?? '/';
  const { t } = useI18n();
  const { authReady, user, signOut } = useAuth();
  const navGroups = shellNavigation({ currentApp: APP, pathname, t });
  const current = navGroups.flatMap((group) => group.items).find((item) => item.active);
  const header = useWorkspaceHeader({
    ownerId: user?.uid ?? null,
    identity: user?.email ?? undefined,
    t,
    search: searchGlobalRecords,
    fetchReminders: fetchWorkspaceReminders,
    fetchScope: fetchScopeOptions,
  });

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
      {...header}
      linkComponent={Link}
    >
      {authReady ? children : <LoadingState rows={6} />}
    </AppShell>
  );
}
