'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { Button } from '@aqar/ui/primitives';
import { I18nProvider, useI18n } from '@aqar/i18n';
import type { Locale } from '@aqar/i18n';
import { AppShell, shellLabels, shellNavigation } from '@aqar/ui/shell';
import type { AppSlug } from '@aqar/ui/shell';
import { fetchWorkspaceReminders, type WorkspaceReminders } from '../features/crm/crmService';
import { useQuickAdd } from './quick-add';

/**
 * The application's own shell wiring.
 *
 * The navigation is not defined here: `@aqar/ui/shell` holds the product's one navigation - the
 * legacy sidebar's groups, items and order - and each item links to the application that serves
 * it. This file says which application is rendering, so the shell can mark the page the reader is
 * on and send every other item to the application that owns it.
 *
 * The header is the shell's. What this file adds is the session (who is signed in, and how to sign
 * out), the one thing only this application can answer - the workspace's due reminders, which this
 * application owns the screens for - and its primary action, quick add. Quick add lives here rather
 * than on a page because the legacy header carries it on every route: a call does not wait for the
 * operator to navigate first. The dialog itself is hosted by `QuickAddProvider` in `providers.tsx`,
 * above this shell, so the dashboard can open the same one the header does.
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
    <Button type="button" onClick={() => void quickAdd?.openQuickAdd()} aria-label={t('nav.quickAdd')}>
      <Plus className="size-4" />
      <span className="hidden sm:inline">{t('nav.quickAdd')}</span>
    </Button>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const { t } = useI18n();
  const { authReady, user, signOut } = useAuth();
  const navGroups = shellNavigation({ currentApp: APP, pathname, t });
  const current = navGroups.flatMap((group) => group.items).find((item) => item.active);
  const [reminders, setReminders] = useState<WorkspaceReminders | null>(null);
  const [remindersLoading, setRemindersLoading] = useState(false);
  const [remindersError, setRemindersError] = useState(false);

  useEffect(() => {
    if (!user) {
      setReminders(null);
      setRemindersLoading(false);
      setRemindersError(false);
      return;
    }
    const controller = new AbortController();
    setRemindersLoading(true);
    setRemindersError(false);
    fetchWorkspaceReminders(controller.signal)
      .then((snapshot) => {
        if (!controller.signal.aborted) setReminders(snapshot);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRemindersError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setRemindersLoading(false);
      });
    return () => controller.abort();
  }, [user?.uid]);

  // Sign-in is not a workspace screen: the shell belongs on the pages behind the door, so it steps
  // aside while the session resolves and while nobody is signed in, and the gate inside renders the
  // chrome-free sign-in screen.
  if (authReady && !user) return <>{children}</>;

  return (
    <AppShell
      brand={{ name: t('app.name'), tagline: t('app.brandTagline') }}
      navGroups={navGroups}
      title={current?.label ?? t('app.name')}
      labels={shellLabels(t)}
      owner={{ name: user?.displayName || t('nav.ownerFallback'), detail: user?.email ?? undefined }}
      onSignOut={() => void signOut()}
      notifications={{
        snapshot: reminders,
        loading: remindersLoading,
        error: remindersError,
        onViewAll: () => router.push('/activities'),
        identity: user?.email ?? undefined,
      }}
      headerActions={<QuickAddButton />}
      sidebarActions={<ShellLocaleSwitch />}
      linkComponent={Link}
    >
      {children}
    </AppShell>
  );
}
