'use client';
import Link from 'next/link';
import { fetchScopeOptions, fetchWorkspaceReminders, searchGlobalRecords } from '@aqar/api-client';
import { useAuth } from '@aqar/auth';
import { usePathname } from 'next/navigation';
import { useI18n } from '@aqar/i18n';
import { AppShell, SignedOutFrame, shellLabels, shellNavigation, useWorkspaceHeader } from '@aqar/ui/shell';
import type { AppSlug } from '@aqar/ui/shell';

/**
 * The application's own shell wiring.
 *
 * The navigation is not defined here: `@aqar/ui/shell` holds the product's one navigation - its
 * groups, items and order - and each item links to the application that serves
 * it. This file says which application is rendering, so the shell can mark the page the reader is
 * on and send every other item to the application that owns it.
 */
const APP: AppSlug = 'venture-studio';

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
  // Sign-in is not a workspace screen: the shell belongs on the pages behind the door, so it steps
  // aside while the session resolves and while nobody is signed in, and the gate inside renders the
  // chrome-free sign-in screen.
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
      {...header}
      linkComponent={Link}
    >
      {children}
    </AppShell>
  );
}
