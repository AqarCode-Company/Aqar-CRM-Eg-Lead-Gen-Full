'use client';
import { useEffect, useState } from 'react';
import {
  Lightbulb,
  Radar,
  Activity as ActivityIcon,
  BarChart3,
  Bell,
  Building2,
  CalendarClock,
  BriefcaseBusiness,
  CalendarRange,
  FileSpreadsheet,
  GitBranch,
  LayoutDashboard,
  Languages,
  LogOut,
  Plus,
  Search,
  Moon,
  Settings,
  Palette,
  ListChecks,
  Send,
  Sun,
  Share2,
  Target,
  Users,
  X,
  Globe,
} from 'lucide-react';
import { Sparkles } from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { Tooltip } from '../ui/Tooltip';
import { AppShell as SharedAppShell } from '@aqar/ui/shell';
import type { ShellNavGroup } from '@aqar/ui/shell';
import { CommandPalette, type PaletteItem } from './CommandPalette';
import { applyTheme, readTheme, type ThemeMode } from '../../lib/theme';
import { createAbortableRequestController, createRequestSequenceGuard } from '../../lib/requestSequence';
import type { GlobalSearchResult, NotificationSnapshot } from '../../services/crmService';
import { useTenant } from '@aqar/tenant-context';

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

interface NavEntry {
  route: NavRoute;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
}

/**
 * Navigation is grouped the way the reference app groups its own: one labelled
 * workspace group for the pipeline surfaces and a second for the data tools.
 */
const NAV_GROUPS: Array<{ titleKey: string; items: NavEntry[] }> = [
  {
    titleKey: 'nav.groupWorkspace',
    items: [
      { route: 'dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard },
      { route: 'prospects', labelKey: 'nav.prospects', icon: Target },
      { route: 'companies', labelKey: 'nav.companies', icon: Building2 },
      { route: 'contacts', labelKey: 'nav.contacts', icon: Users },
      { route: 'opportunities', labelKey: 'nav.opportunities', icon: GitBranch },
      { route: 'follow-ups', labelKey: 'nav.followUps', icon: CalendarClock },
      { route: 'activities', labelKey: 'nav.activities', icon: ActivityIcon },
    ],
  },
  {
    titleKey: 'nav.groupIntelligence',
    items: [
      { route: 'competitors', labelKey: 'nav.competitors', icon: Radar },
      { route: 'ideas', labelKey: 'nav.ideas', icon: Lightbulb },
      { route: 'assistant', labelKey: 'nav.assistant', icon: Sparkles },
      { route: 'campaigns', labelKey: 'nav.campaigns', icon: Send },
      { route: 'jobs', labelKey: 'nav.jobs', icon: ListChecks },
      { route: 'social', labelKey: 'nav.social', icon: Share2 },
      { route: 'websites', labelKey: 'nav.websites', icon: Globe },
      { route: 'channels', labelKey: 'nav.channels', icon: CalendarRange },
      { route: 'matching', labelKey: 'nav.matching', icon: BriefcaseBusiness },
    ],
  },
  {
    titleKey: 'nav.groupData',
    items: [
      { route: 'imports', labelKey: 'nav.imports', icon: FileSpreadsheet },
      { route: 'reports', labelKey: 'nav.reports', icon: BarChart3 },
      { route: 'settings', labelKey: 'nav.settings', icon: Settings },
      { route: 'style', labelKey: 'nav.style', icon: Palette },
    ],
  },
];

/**
 * The legacy application's host for the shared shell.
 *
 * The shell itself - the frame, the sidebar, the header, the footer, the drawer, the skip link -
 * lives in `@aqar/ui/shell` and is the same component the seven applications render. What stays
 * here is what only this application has: the route union, the grouped navigation table, the
 * command palette, the notification panel and the quick-add action.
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
  const { t, locale, setLocale } = useI18n();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GlobalSearchResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchAbort] = useState(createAbortableRequestController);
  const [searchGuard] = useState(createRequestSequenceGuard);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationSnapshot | null>(null);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsError, setNotificationsError] = useState(false);
  const [notificationsAbort] = useState(createAbortableRequestController);
  const [notificationsGuard] = useState(createRequestSequenceGuard);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const query = searchQuery.trim();
    if (!paletteOpen || query.length < 2 || !user) {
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
  }, [paletteOpen, searchQuery, user?.uid]);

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

  useEffect(() => {
    if (!notificationsOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNotificationsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [notificationsOpen]);

  const [theme, setTheme] = useState<ThemeMode>(readTheme);

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
  };

  const navGroups: ShellNavGroup[] = NAV_GROUPS.map((group) => ({
    title: t(group.titleKey),
    items: group.items.map(({ route, labelKey, icon }) => ({
      id: route,
      label: t(labelKey),
      icon,
      onSelect: () => onNavigate(route),
    })),
  }));

  const paletteItems: PaletteItem[] = [
    ...searchResults.map((result) => ({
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
    })),
    ...NAV_GROUPS.flatMap((group) =>
      group.items.map((entry) => ({
        id: entry.route,
        label: t(entry.labelKey),
        group: t(group.titleKey),
        icon: entry.icon,
        onSelect: () => onNavigate(entry.route),
      })),
    ),
    {
      id: 'quick-add',
      label: t('nav.quickAdd'),
      group: t('common.add'),
      icon: Plus,
      onSelect: onOpenQuickAdd,
    },
  ];
  const activeRouteLabel = NAV_GROUPS.flatMap((group) => group.items)
    .find((entry) => entry.route === activeRoute)?.labelKey ?? 'nav.dashboard';
  const notificationCount = (notifications?.overdueCount ?? 0) +
    (notifications?.dueTodayCount ?? 0) + (notifications?.upcomingCount ?? 0);

  return (
    <>
      <SharedAppShell
        brand={{ name: t('app.name'), tagline: t('app.brandTagline') }}
        navGroups={navGroups}
        activeHref={activeRoute}
        title={t(activeRouteLabel)}
        owner={{ name: user?.displayName || t('nav.ownerFallback'), detail: user?.email ?? undefined }}
        labels={{
          skipToContent: t('app.skipToContent'),
          navigation: t('nav.mainNavigation'),
          openNavigation: t('app.openNavigation'),
          closeNavigation: t('app.closeNavigation'),
          collapseSidebar: t('app.collapseSidebar'),
          expandSidebar: t('app.expandSidebar'),
        }}
        headerSearch={
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label={`${t('app.searchTrigger')} ⌘K`}
            aria-expanded={paletteOpen}
            aria-controls="crm-command-palette"
            aria-keyshortcuts="Meta+K Control+K"
            className="flex min-w-0 max-w-sm flex-1 items-center gap-2.5 rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] bg-[color-mix(in_oklab,var(--muted)_40%,transparent)] px-3 py-1.5 text-start transition-all hover:border-[color-mix(in_oklab,var(--ring)_40%,transparent)] hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <Search className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
            <span className="truncate text-sm text-[var(--muted-foreground)]">
              {t('app.searchTrigger')}
            </span>
            <kbd
              aria-hidden="true"
              className="ms-auto hidden rounded-md border border-[var(--border)] bg-[var(--background)] px-1.5 py-0.5 font-mono-tech text-3xs text-[var(--muted-foreground)] sm:block"
            >
              ⌘K
            </kbd>
          </button>
        }
        headerActions={
          <>
            <div className="relative">
              <Tooltip label={t('app.notifications')}>
                <button
                  type="button"
                  onClick={() => setNotificationsOpen((open) => !open)}
                  aria-label={`${t('app.notifications')}: ${notificationCount}`}
                  aria-expanded={notificationsOpen}
                  aria-controls="crm-notifications-panel"
                  className="relative grid size-8 place-items-center rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] text-[var(--muted-foreground)] transition-all hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)]"
                >
                  <Bell className="size-4" />
                  {notificationCount > 0 && (
                    <span
                      aria-live="polite"
                      className="absolute -end-1 -top-1 min-w-4 rounded-full bg-[var(--error)] px-1 text-center font-mono-tech text-3xs text-white"
                    >
                      {notificationCount > 99 ? '99+' : notificationCount}
                    </span>
                  )}
                </button>
              </Tooltip>
              {notificationsOpen && (
                <div
                  id="crm-notifications-panel"
                  role="dialog"
                  aria-label={t('app.notificationsTitle')}
                  className="absolute end-0 top-full z-[var(--z-menu)] mt-2 w-[var(--menu-width)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--popover)] shadow-[var(--shadow-popover)]"
                >
                  <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-3">
                    <div>
                      <div className="text-sm font-semibold text-[var(--foreground)]">{t('app.notificationsTitle')}</div>
                      <div className="text-3xs text-[var(--muted-foreground)]">{workspace.ownerName || workspace.ownerEmail}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNotificationsOpen(false)}
                      aria-label={t('app.closeNotifications')}
                      className="grid size-7 place-items-center rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--surface-secondary)]"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 border-b border-[var(--border)] p-2">
                    <div className="rounded-lg bg-[var(--surface-secondary)] p-2">
                      <div className="font-mono-tech text-base font-semibold text-[var(--error-text)]">{notifications?.overdueCount ?? 0}</div>
                      <div className="text-3xs text-[var(--muted-foreground)]">{t('app.overdue')}</div>
                    </div>
                    <div className="rounded-lg bg-[var(--surface-secondary)] p-2">
                      <div className="font-mono-tech text-base font-semibold text-[var(--foreground)]">{notifications?.dueTodayCount ?? 0}</div>
                      <div className="text-3xs text-[var(--muted-foreground)]">{t('app.dueToday')}</div>
                    </div>
                    <div className="rounded-lg bg-[var(--surface-secondary)] p-2">
                      <div className="font-mono-tech text-base font-semibold text-[var(--foreground)]">{notifications?.upcomingCount ?? 0}</div>
                      <div className="text-3xs text-[var(--muted-foreground)]">{t('app.upcoming')}</div>
                    </div>
                  </div>
                  <div className="max-h-72 overflow-y-auto p-1.5">
                    {notificationsLoading ? (
                      <div role="status" className="px-3 py-5 text-center text-xs text-[var(--muted-foreground)]">{t('common.loading')}</div>
                    ) : notificationsError ? (
                      <div className="px-3 py-5 text-center text-xs text-[var(--error-text)]">{t('app.notificationsError')}</div>
                    ) : (notifications?.items.length ?? 0) === 0 ? (
                      <div className="px-3 py-5 text-center text-xs text-[var(--muted-foreground)]">{t('app.notificationsEmpty')}</div>
                    ) : (
                      notifications?.items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setNotificationsOpen(false);
                            onNavigate('activities');
                          }}
                          className="flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-start transition-colors hover:bg-[var(--surface-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                        >
                          <span className="mt-1 size-2 shrink-0 rounded-full bg-[var(--warning)]" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-medium text-[var(--foreground)]">{item.summary}</span>
                            <span className="block truncate text-3xs text-[var(--muted-foreground)]">{item.companyName}</span>
                          </span>
                          <span className="shrink-0 font-mono-tech text-3xs text-[var(--muted-foreground)]">
                            {item.dueAt
                              ? new Intl.DateTimeFormat(
                                  locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB-u-nu-latn',
                                  { dateStyle: 'short', timeStyle: 'short' },
                                ).format(item.dueAt)
                              : ''}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                  <div className="border-t border-[var(--border)] p-2">
                    <button
                      type="button"
                      onClick={() => {
                        setNotificationsOpen(false);
                        onNavigate('activities');
                      }}
                      className="w-full rounded-lg px-2 py-2 text-xs font-medium text-[var(--primary-text)] hover:bg-[var(--surface-secondary)]"
                    >
                      {t('app.viewAllReminders')}
                    </button>
                  </div>
                </div>
              )}
            </div>
            <Tooltip label={theme === 'dark' ? t('app.switchToLight') : t('app.switchToDark')}>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? t('app.switchToLight') : t('app.switchToDark')}
                className="grid size-8 place-items-center rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] text-[var(--muted-foreground)] transition-all hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)]"
              >
                {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
              </button>
            </Tooltip>
            <button
              type="button"
              onClick={onOpenQuickAdd}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-1.5 text-sm font-medium text-[var(--primary-foreground)] shadow-sm transition-opacity hover:opacity-90"
            >
              <Plus className="size-3.5" />
              <span className="hidden sm:inline">{t('nav.quickAdd')}</span>
            </button>
          </>
        }
        sidebarActions={
          <>
            <Tooltip
              label={locale === 'ar' ? t('app.switchToEnglish') : t('app.switchToArabic')}
              side="top"
            >
              <button
                type="button"
                onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
                aria-label={`${locale === 'ar' ? 'EN' : 'AR'} — ${locale === 'ar' ? t('app.switchToEnglish') : t('app.switchToArabic')}`}
                className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] px-2.5 text-2xs font-semibold text-[var(--muted-foreground)] transition-all hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)]"
              >
                <Languages className="size-3.5 shrink-0" />
                <span className="font-mono uppercase">{locale === 'ar' ? 'en' : 'ar'}</span>
              </button>
            </Tooltip>
            <Tooltip label={t('app.signOut')} side="top">
              <button
                type="button"
                onClick={() => void signOut()}
                aria-label={t('app.signOut')}
                className="grid size-8 shrink-0 place-items-center rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] text-[var(--muted-foreground)] transition-all hover:bg-[var(--error-muted)] hover:text-[var(--error-text)]"
              >
                <LogOut className="size-3.5" />
              </button>
            </Tooltip>
          </>
        }
      >
        {children}
      </SharedAppShell>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        items={paletteItems}
        onQueryChange={setSearchQuery}
        loading={searchLoading}
        loadingLabel={t('common.loading')}
        title={t('app.paletteTitle')}
        placeholder={t('app.searchTrigger')}
        emptyLabel={t('app.paletteEmpty')}
      />
    </>
  );
}
