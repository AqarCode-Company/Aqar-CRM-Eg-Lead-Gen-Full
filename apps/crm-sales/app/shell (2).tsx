'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { I18nProvider, useI18n } from '@aqar/i18n';
import type { Locale } from '@aqar/i18n';
import { AppShell, SignedOutFrame, shellLabels, shellNavigation } from '@aqar/ui/shell';
import type { AppSlug } from '@aqar/ui/shell';
import { fetchWorkspaceReminders, type WorkspaceReminders } from '../features/crm/crmService';
import { useShellRecordSearch } from './shell-search';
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
 * out), the two things only this application can answer - the workspace's due reminders, which this
 * application owns the screens for, and the palette's record search - and its primary action, quick
 * add. Quick add lives here rather than on a page because the legacy header carries it on every
 * route: a call does not wait for the operator to navigate first. The dialog itself is hosted by
 * `QuickAddProvider` in `providers.tsx`, above this shell, so the dashboard can open the same one
 * the header does.
 *
 * The palette's navigation rows come from `@aqar/ui/shell`. The records are this file's: a company
 * or a contact typed into the palette is a server search scoped to this workspace, and choosing one
 * opens the record the way the legacy header did - a company profile, a contact's company profile,
 * an opportunity's board.
 */
const APP: AppSlug = 'crm-sales';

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
  const router = useRouter();
  const { t } = useI18n();
  const { authReady, user, signOut } = useAuth();
  const quickAdd = useQuickAdd();
  const navGroups = shellNavigation({ currentApp: APP, pathname, t });
  const current = navGroups.flatMap((group) => group.items).find((item) => item.active);
  // Reminders belong to the identity that fetched them, so the state carries its owner. A snapshot
  // is only ever rendered for the account that asked for it: if a different account signs in on the
  // same browser - no sign-out in between, so `user` never passes through null - the previous
  // account's counts cannot appear beside the new one's name, not even for the frame before the new
  // fetch resolves. Clearing alone is not enough; the owner check is what makes it impossible.
  const [reminders, setReminders] = useState<{ owner: string; snapshot: WorkspaceReminders | null } | null>(null);
  const [remindersLoading, setRemindersLoading] = useState(false);
  const [remindersError, setRemindersError] = useState(false);
  const [reminderRefreshTick, setReminderRefreshTick] = useState(0);
  const reminderOwner = user?.uid ?? null;
  const snapshot = reminders && reminders.owner === reminderOwner ? reminders.snapshot : null;

  const search = useShellRecordSearch({
    ownerId: reminderOwner,
    label: t,
    onOpen: (result) => {
      if (result.type === 'company') {
        router.push(`/companies/${encodeURIComponent(result.id)}`);
      } else if (result.type === 'contact') {
        // A contact has no route of its own; its company's profile is where it is read and edited.
        router.push(result.companyId ? `/companies/${encodeURIComponent(result.companyId)}` : '/contacts');
      } else {
        router.push('/opportunities');
      }
    },
  });

  useEffect(() => {
    const invalidateReminders = () => setReminderRefreshTick((current) => current + 1);
    window.addEventListener('aqar:reminders-invalidated', invalidateReminders);
    return () => window.removeEventListener('aqar:reminders-invalidated', invalidateReminders);
  }, []);

  useEffect(() => {
    setReminders(null);
    if (!reminderOwner) {
      setRemindersLoading(false);
      setRemindersError(false);
      return;
    }
    const owner = reminderOwner;
    const controller = new AbortController();
    setRemindersLoading(true);
    setRemindersError(false);
    fetchWorkspaceReminders(controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setReminders({ owner, snapshot: next });
      })
      .catch(() => {
        if (!controller.signal.aborted) setRemindersError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setRemindersLoading(false);
      });
    return () => controller.abort();
  }, [reminderOwner, reminderRefreshTick]);

  // Sign-in is not a workspace screen: the shell belongs on the pages behind the door, so it steps
  // aside while the session resolves and while nobody is signed in, and the gate inside renders the
  // chrome-free sign-in screen.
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
      notifications={{
        snapshot,
        loading: remindersLoading,
        error: remindersError,
        onViewAll: () => router.push('/activities'),
        identity: user?.email ?? undefined,
      }}
      quickAdd={{ label: t('nav.quickAdd'), onSelect: () => void quickAdd?.openQuickAdd() }}
      palette={{ extraItems: search.extraItems, loading: search.loading, onQueryChange: search.onQueryChange }}
      linkComponent={Link}
    >
      {children}
    </AppShell>
  );
}
