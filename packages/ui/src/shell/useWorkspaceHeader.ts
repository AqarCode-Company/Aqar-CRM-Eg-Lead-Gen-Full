'use client';
import { useEffect, useState } from 'react';
import type { AppShellProps } from './AppShell';
import type { ShellNotificationSnapshot } from './ShellNotifications';
import { DEFAULT_APP_URLS } from './apps';
import { syncScope } from './scope';
import type { ScopeOptions } from './ScopeFields';
import { useShellRecordSearch, type ShellSearch } from './useShellRecordSearch';

/** A screen that changed a follow-up fires this, and the bell counts again. */
export const REMINDERS_INVALIDATED_EVENT = 'aqar:reminders-invalidated';

/** The query CRM & Sales opens quick add on, so another application's header can ask for it. */
export const QUICK_ADD_PARAM = 'quick-add';

/** Follow a CRM & Sales path from an application that does not serve it. */
function openInCrm(path: string): void {
  window.location.assign(`${DEFAULT_APP_URLS['crm-sales']}${path}`);
}

/**
 * The header controls that need the workspace's data: the market and place, the reminders bell, the
 * palette's record search and quick add. Every application has them on every screen.
 *
 * The records all live in CRM & Sales. That application passes its own router and its own quick add;
 * the other six leave both out and the reader is sent to CRM & Sales by address.
 *
 * Reminders belong to the identity that fetched them, so the state carries its owner. If a different
 * account signs in on the same browser with no sign-out in between, the previous account's counts
 * cannot appear beside the new one's name, not even for the frame before the new fetch resolves.
 */
export function useWorkspaceHeader({
  ownerId,
  identity,
  t,
  search,
  fetchReminders,
  fetchScope,
  open = openInCrm,
  onQuickAdd,
}: {
  ownerId: string | null;
  /** Who the reminders belong to, shown under the panel's title. */
  identity?: string;
  t: (path: string) => string;
  search: ShellSearch;
  fetchReminders: (signal: AbortSignal) => Promise<ShellNotificationSnapshot>;
  /** The market tree and the places the header's picker offers. */
  fetchScope: () => Promise<ScopeOptions>;
  open?: (path: string) => void;
  onQuickAdd?: () => void;
}): Required<Pick<AppShellProps, 'notifications' | 'palette' | 'quickAdd' | 'scope'>> {
  const [reminders, setReminders] = useState<{ owner: string; snapshot: ShellNotificationSnapshot } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const records = useShellRecordSearch({
    ownerId,
    search,
    label: t,
    onOpen: (record) => {
      // A contact has no route of its own; its company's profile is where it is read and edited.
      const companyId = record.type === 'company' ? record.id : record.type === 'contact' ? record.companyId : null;
      if (companyId) open(`/companies/${encodeURIComponent(companyId)}`);
      else open(record.type === 'contact' ? '/contacts' : '/opportunities');
    },
  });

  // After every render, because the host renders on each navigation and the page it lands on has no
  // market or place of its own. It changes nothing when the two already agree.
  useEffect(() => {
    if (ownerId === null) return;
    syncScope(ownerId);
  });

  useEffect(() => {
    const invalidate = () => setRefreshTick((current) => current + 1);
    window.addEventListener(REMINDERS_INVALIDATED_EVENT, invalidate);
    return () => window.removeEventListener(REMINDERS_INVALIDATED_EVENT, invalidate);
  }, []);

  useEffect(() => {
    setReminders(null);
    setError(false);
    setLoading(ownerId !== null);
    if (ownerId === null) return;
    const controller = new AbortController();
    fetchReminders(controller.signal)
      .then((snapshot) => {
        if (!controller.signal.aborted) setReminders({ owner: ownerId, snapshot });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [ownerId, refreshTick, fetchReminders]);

  return {
    scope: { load: ownerId === null ? null : fetchScope },
    notifications: {
      snapshot: reminders && reminders.owner === ownerId ? reminders.snapshot : null,
      loading,
      error,
      onViewAll: () => open('/activities'),
      identity,
    },
    palette: { extraItems: records.extraItems, loading: records.loading, onQueryChange: records.onQueryChange },
    quickAdd: { label: t('nav.quickAdd'), onSelect: onQuickAdd ?? (() => open(`/companies?${QUICK_ADD_PARAM}=1`)) },
  };
}
