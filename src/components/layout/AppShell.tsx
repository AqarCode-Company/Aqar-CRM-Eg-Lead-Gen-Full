import React, { useEffect, useState } from 'react';
import {
  Lightbulb,
  Radar,
  Activity as ActivityIcon,
  BarChart3,
  Bell,
  Building2,
  ChevronRight,
  CalendarClock,
  BriefcaseBusiness,
  CalendarRange,
  ChevronsLeft,
  ChevronsRight,
  FileSpreadsheet,
  GitBranch,
  LayoutDashboard,
  Languages,
  LogOut,
  Menu,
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
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { Button } from '../ui/Primitives';
import { IconButton } from '../ui/Controls';
import { Sparkles } from 'lucide-react';
import { Tooltip } from '../ui/Tooltip';
import { useFocusTrap } from '../ui/useFocusTrap';
import { CommandPalette, type PaletteItem } from './CommandPalette';
import { ShellBrand, ShellFrame } from './ShellFrame';
import { applyTheme, readTheme, type ThemeMode } from '../../lib/theme';
import { createAbortableRequestController, createRequestSequenceGuard } from '../../lib/requestSequence';
import type { GlobalSearchResult, NotificationSnapshot } from '../../services/crmService';
import type { Workspace } from '../../types/crm';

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
  workspace: Workspace;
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

const COLLAPSE_KEY = 'aqar.sidebar.collapsed';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function AppShell({
  activeRoute,
  onNavigate,
  onOpenQuickAdd,
  onSelectCompany,
  workspace,
  refreshTick,
  children,
}: AppShellProps) {
  const { user, signOut } = useAuth();
  const { t, locale, setLocale } = useI18n();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileNavigationRef = useFocusTrap<HTMLElement>(mobileMenuOpen);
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
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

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

  const [collapsed, setCollapsed] = useState<boolean>(readCollapsed);
  const [theme, setTheme] = useState<ThemeMode>(readTheme);

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
  };

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, String(collapsed));
    } catch {
      /* a blocked storage API must not break the shell */
    }
  }, [collapsed]);

  // The drawer closes on navigation, like the reference app.
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [activeRoute]);

  const handleNav = (route: NavRoute) => {
    onNavigate(route);
    setMobileMenuOpen(false);
  };


  const sidebarContent = (isCollapsed: boolean) => (
    <nav
      aria-label={t('nav.mainNavigation')}
      className="crm-shell-nav"
    >
      {/* Brand lockup: the shared one, so the public pages cannot drift into a second lockup. */}
      <div className="crm-shell-brand-row">
        <ShellBrand
          name={t('app.name')}
          tagline={isCollapsed ? undefined : t('app.brandTagline')}
          compact={isCollapsed}
        />
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label={t('app.closeNavigation')}
          className="ms-auto grid size-7 place-items-center rounded-lg text-[var(--muted-foreground)] hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)] lg:hidden"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Sections */}
      <div className="crm-shell-nav-body">
        {NAV_GROUPS.map((group) => (
          <div key={group.titleKey} className="crm-shell-nav-group">
            {isCollapsed ? (
              <div className="mx-2 my-1 h-px bg-[color-mix(in_oklab,var(--border)_50%,transparent)]" />
            ) : (
              <p className="crm-shell-nav-title">{t(group.titleKey)}</p>
            )}
            <ul className="space-y-0.5">
              {group.items.map(({ route, labelKey, icon: Icon }) => {
                const active = activeRoute === route;
                const item = (
                  <button
                    type="button"
                    onClick={() => handleNav(route)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center rounded-xl transition-all duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--sidebar)] ${
                      isCollapsed ? 'mx-auto size-9 justify-center' : 'w-full gap-2.5 px-3 py-2'
                    } ${
                      active
                        ? 'bg-[color-mix(in_oklab,var(--primary)_10%,transparent)] text-[var(--accent-text-strong)] ring-1 ring-[color-mix(in_oklab,var(--primary)_20%,transparent)]'
                        : 'text-[var(--muted-foreground)] hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    <Icon className={`size-4 shrink-0 ${active ? 'text-[var(--primary-text)]' : ''}`} />
                    {!isCollapsed && <span className="truncate text-sm font-medium">{t(labelKey)}</span>}
                  </button>
                );
                return (
                  <li key={route}>
                    {isCollapsed ? (
                      <Tooltip label={t(labelKey)} side="right">
                        {item}
                      </Tooltip>
                    ) : (
                      item
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      {/* Footer */}
      <div className="shrink-0 border-t border-[color-mix(in_oklab,var(--border)_60%,transparent)] p-2">
        {!isCollapsed && (
          <div className="mb-2 px-1">
            <div className="truncate text-xs font-medium text-[var(--foreground)]">
              {user?.displayName || t('nav.ownerFallback')}
            </div>
            <div className="truncate font-mono-tech text-3xs text-[var(--muted-foreground)]">
              {user?.email}
            </div>
          </div>
        )}
        <div className={`flex items-center gap-1.5 ${isCollapsed ? 'flex-col' : ''}`}>
          <Tooltip
            label={locale === 'ar' ? t('app.switchToEnglish') : t('app.switchToArabic')}
            side={isCollapsed ? 'right' : 'top'}
          >
            <button
              type="button"
              onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
              aria-label={`${locale === 'ar' ? 'EN' : 'AR'} — ${locale === 'ar' ? t('app.switchToEnglish') : t('app.switchToArabic')}`}
              className={`flex h-8 items-center justify-center gap-1.5 rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] text-2xs font-semibold text-[var(--muted-foreground)] transition-all hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)] ${
                isCollapsed ? 'w-8' : 'flex-1 px-2.5'
              }`}
            >
              <Languages className="size-3.5 shrink-0" />
              {!isCollapsed && <span className="font-mono uppercase">{locale === 'ar' ? 'en' : 'ar'}</span>}
            </button>
          </Tooltip>
          <Tooltip label={t('app.signOut')} side={isCollapsed ? 'right' : 'top'}>
            <button
              type="button"
              onClick={() => void signOut()}
              aria-label={t('app.signOut')}
              className="grid size-8 shrink-0 place-items-center rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] text-[var(--muted-foreground)] transition-all hover:bg-[var(--error-muted)] hover:text-[var(--error-text)]"
            >
              <LogOut className="size-3.5" />
            </button>
          </Tooltip>
        </div>
      </div>
    </nav>
  );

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
      <ShellFrame
        footer={true}
        skipLabel={t('app.skipToContent')}
        sidebar={
          <>
            {/* Phones and tablets: the sidebar is a drawer over a scrim, and it closes on
                navigation or Escape. From lg up it is a column of the shell. */}
            {mobileMenuOpen && (
              <div className="crm-shell-scrim" onClick={() => setMobileMenuOpen(false)} />
            )}
            <aside
              id="crm-primary-navigation"
              ref={mobileNavigationRef}
              role={mobileMenuOpen ? 'dialog' : undefined}
              aria-label={t('nav.mainNavigation')}
              aria-modal={mobileMenuOpen || undefined}
              tabIndex={-1}
              data-print="hide"
              className={`crm-shell-sidebar ${
                collapsed ? 'lg:w-[var(--sidebar-width-collapsed)]' : 'lg:w-[var(--sidebar-width)]'
              } ${mobileMenuOpen ? 'w-64 translate-x-0' : '-translate-x-full rtl:translate-x-full lg:translate-x-0 rtl:lg:translate-x-0'} ${
                mobileMenuOpen ? '' : 'crm-shell-sidebar-closed'
              }`}
            >
              {sidebarContent(collapsed)}
            </aside>
          </>
        }
        header={
          <>
              <div className="flex shrink-0 items-center gap-2">
                <Tooltip label={t('app.openNavigation')} side="bottom">
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(true)}
                    aria-label={t('app.openNavigation')}
                    aria-expanded={mobileMenuOpen}
                    aria-controls="crm-primary-navigation"
                    className="grid size-8 place-items-center rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] text-[var(--muted-foreground)] transition-all hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)] lg:hidden"
                  >
                    <Menu className="size-4" />
                  </button>
                </Tooltip>
                <Tooltip
                  label={collapsed ? t('app.expandSidebar') : t('app.collapseSidebar')}
                  side="bottom"
                >
                  <button
                    type="button"
                    onClick={() => setCollapsed((c) => !c)}
                    aria-label={collapsed ? t('app.expandSidebar') : t('app.collapseSidebar')}
                    className="hidden size-8 place-items-center rounded-xl border border-[color-mix(in_oklab,var(--border)_60%,transparent)] text-[var(--muted-foreground)] transition-all hover:bg-[color-mix(in_oklab,var(--muted)_60%,transparent)] hover:text-[var(--foreground)] lg:grid"
                  >
                    <Menu className="size-4" />
                  </button>
                </Tooltip>
              </div>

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
                <kbd aria-hidden="true" className="ms-auto hidden rounded-md border border-[var(--border)] bg-[var(--background)] px-1.5 py-0.5 font-mono-tech text-3xs text-[var(--muted-foreground)] sm:block">
                  ⌘K
                </kbd>
              </button>

              <div className="hidden min-w-0 flex-1 items-center gap-2 ps-2 text-xs text-[var(--muted-foreground)] md:flex">
                <span className="max-w-36 truncate font-medium text-[var(--foreground)]">{workspace.ownerName || t('app.ownerFallback')}</span>
                <ChevronRight className="size-3 shrink-0" />
                <span className="truncate">{t(activeRouteLabel)}</span>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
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
                        <span aria-live="polite" className="absolute -end-1 -top-1 min-w-4 rounded-full bg-[var(--error)] px-1 text-center font-mono-tech text-3xs leading-4 text-white">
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
                        <button type="button" onClick={() => setNotificationsOpen(false)} aria-label={t('app.closeNotifications')} className="grid size-7 place-items-center rounded-lg text-[var(--muted-foreground)] hover:bg-[var(--surface-secondary)]">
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
                                {item.dueAt ? new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' }).format(item.dueAt) : ''}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                      <div className="border-t border-[var(--border)] p-2">
                        <button type="button" onClick={() => { setNotificationsOpen(false); onNavigate('activities'); }} className="w-full rounded-lg px-2 py-2 text-xs font-medium text-[var(--primary-text)] hover:bg-[var(--surface-secondary)]">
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
              </div>
        
          </>
        }
      >
        <div className="crm-route-content min-w-0">{children}</div>
      </ShellFrame>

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
