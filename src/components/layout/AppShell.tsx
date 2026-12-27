'use client';
import { useEffect, useState } from 'react';
import { Building2, GitBranch, Users } from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { AppShell as SharedAppShell, shellLabels, shellNavigation } from '@aqar/ui/shell';
import type { ShellNavGroup, ShellPaletteItem } from '@aqar/ui/shell';
import { createAbortableRequestController, createRequestSequenceGuard } from '../../lib/requestSequence';
import type { GlobalSearchResult, NotificationSnapshot } from '../../services/crmService';
import { useTenant } from '@aqar/tenant-context';
import { ROUTE_PATHS } from './routePaths';

/** The screens this app renders; the rest of the navigation belongs to the Next applications. */
const LEGACY_ROUTES: ReadonlySet<string> = new Set(Object.keys(ROUTE_PATHS));

export type NavRoute =
  | 'dashboard'
  | 'prospects'
  | 'ideas'
  | 'companies'
  | 'contacts'
  | 'opportunities'
  | 'activities'
  | 'follow-ups'
  | 'imports'
  | 'competitors'
  | 'assistant'
  | 'campaigns'
  | 'jobs'
  | 'social'
  | 'websites'
  | 'channels'
  | 'matching'
  | 'reports'
  | 'settings'
  | 'style';

interface AppShellProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  onOpenQuickAdd: () => void;
  onSelectCompany: (companyId: string) => void;
  refreshTick: number;
  children: React.ReactNode;
}

/**
 * The legacy host's shell wiring.
 *
 * The chrome is `@aqar/ui/shell`'s, controls included: the search trigger, the command palette, the
 * reminders bell, the theme switch, the quick add, the identity block, the language switch and sign
 * out are the shell's components, rendered in the shell's order, so the seven applications that
 * render the same shell cannot drift into a different header. What stays here is the one thing only
 * this host has - its data: global search results, the reminders snapshot, and quick add opening the
 * legacy modal. Its routes are state rather than URLs, so each navigation item is a callback.
 */

export function AppShell({
  activeRoute,
  onNavigate,
  onOpenQuickAdd,
  onSelectCompany,
  refreshTick,
  children,
}: AppShellProps) {
  const workspace = useTenant();
  const { user, signOut } = useAuth();
  const { t } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GlobalSearchResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchAbort] = useState(createAbortableRequestController);
  const [searchGuard] = useState(createRequestSequenceGuard);
  const [notifications, setNotifications] = useState<NotificationSnapshot | null>(null);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsError, setNotificationsError] = useState(false);
  const [notificationsAbort] = useState(createAbortableRequestController);
  const [notificationsGuard] = useState(createRequestSequenceGuard);

  useEffect(() => {
    const query = searchQuery.trim();
    if (query.length < 2 || !user) {
      searchAbort.abort();
      searchGuard.invalidate();
      setSearchResults([]);
      setSearchLoading(false);
      return;
    }
    const timer = window.setTimeout(async () => {
      const signal = searchAbort.begin();
      const requestId = searchGuard.begin();
      setSearchLoading(true);
      try {
        const { searchGlobalRecords } = await import('../../services/crmService');
        if (signal.aborted || !searchGuard.isCurrent(requestId)) return;
        const results = await searchGlobalRecords(user.uid, query, signal);
        if (searchGuard.isCurrent(requestId)) setSearchResults(results);
      } catch {
        if (searchGuard.isCurrent(requestId) && !signal.aborted) setSearchResults([]);
      } finally {
        if (searchGuard.isCurrent(requestId)) setSearchLoading(false);
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      searchAbort.abort();
      searchGuard.invalidate();
    };
  }, [searchQuery, user?.uid]);

  const loadNotifications = async () => {
    if (!user) return;
    const signal = notificationsAbort.begin();
    const requestId = notificationsGuard.begin();
    setNotificationsLoading(true);
    setNotificationsError(false);
    try {
      const { fetchNotifications } = await import('../../services/crmService');
      if (signal.aborted || !notificationsGuard.isCurrent(requestId)) return;
      const result = await fetchNotifications(user.uid, signal);
      if (notificationsGuard.isCurrent(requestId)) setNotifications(result);
    } catch {
      if (notificationsGuard.isCurrent(requestId) && !signal.aborted) setNotificationsError(true);
    } finally {
      if (notificationsGuard.isCurrent(requestId)) setNotificationsLoading(false);
    }
  };

  useEffect(() => {
    void loadNotifications();
    return () => {
      notificationsAbort.abort();
      notificationsGuard.invalidate();
    };
  }, [user?.uid, refreshTick]);

  const navGroups: ShellNavGroup[] = shellNavigation({
    currentApp: 'legacy',
    activeId: activeRoute,
    onSelect: (routeId) => onNavigate(routeId as NavRoute),
    hostRoutes: LEGACY_ROUTES,
    t,
  });

  const paletteItems: ShellPaletteItem[] = searchResults.map((result) => ({
    id: `search-${result.type}-${result.id}`,
    label: result.label,
    searchText: result.secondary ?? '',
    group: t('app.searchResults'),
    hint: t(`app.searchType.${result.type}`),
    icon: result.type === 'company' ? Building2 : result.type === 'contact' ? Users : GitBranch,
    onSelect: () => {
      if (result.type === 'company' || (result.type === 'contact' && result.companyId)) {
        onSelectCompany(result.companyId ?? result.id);
      } else {
        onNavigate(result.type === 'contact' ? 'contacts' : 'opportunities');
      }
    },
  }));

  const activeRouteLabel = navGroups
    .flatMap((group) => group.items)
    .find((entry) => entry.active)?.label ?? t('nav.dashboard');

  return (
    <SharedAppShell
      brand={{ name: t('app.name'), tagline: t('app.brandTagline') }}
      navGroups={navGroups}
      title={activeRouteLabel}
      labels={shellLabels(t)}
      owner={{ name: user?.displayName || t('nav.ownerFallback'), detail: user?.email ?? undefined }}
      onSignOut={() => void signOut()}
      palette={{ extraItems: paletteItems, loading: searchLoading, onQueryChange: setSearchQuery }}
      quickAdd={{ label: t('nav.quickAdd'), onSelect: onOpenQuickAdd }}
      notifications={{
        snapshot: notifications,
        loading: notificationsLoading,
        error: notificationsError,
        onViewAll: () => onNavigate('activities'),
        identity: workspace.ownerName || workspace.ownerEmail,
      }}
    >
      {children}
    </SharedAppShell>
  );
}
