import React, { useEffect, useState } from 'react';
import {
  Activity as ActivityIcon,
  BarChart3,
  Building2,
  CalendarClock,
  ChevronsLeft,
  ChevronsRight,
  FileSpreadsheet,
  GitBranch,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Moon,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { Button } from '../ui/Primitives';
import { IconButton } from '../ui/Controls';
import { Tooltip } from '../ui/Tooltip';
import { applyTheme, readTheme, type ThemeMode } from '../../lib/theme';

export type NavRoute =
  | 'dashboard'
  | 'companies'
  | 'contacts'
  | 'opportunities'
  | 'activities'
  | 'follow-ups'
  | 'imports'
  | 'reports'
  | 'settings';

interface AppShellProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  onOpenQuickAdd: () => void;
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
      { route: 'companies', labelKey: 'nav.companies', icon: Building2 },
      { route: 'contacts', labelKey: 'nav.contacts', icon: Users },
      { route: 'opportunities', labelKey: 'nav.opportunities', icon: GitBranch },
      { route: 'follow-ups', labelKey: 'nav.followUps', icon: CalendarClock },
      { route: 'activities', labelKey: 'nav.activities', icon: ActivityIcon },
    ],
  },
  {
    titleKey: 'nav.groupData',
    items: [
      { route: 'imports', labelKey: 'nav.imports', icon: FileSpreadsheet },
      { route: 'reports', labelKey: 'nav.reports', icon: BarChart3 },
      { route: 'settings', labelKey: 'nav.settings', icon: Settings },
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
  children,
}: AppShellProps) {
  const { user, signOut } = useAuth();
  const { t, locale, setLocale } = useI18n();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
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

  const currentTitle = t(`nav.${activeRoute === 'follow-ups' ? 'followUps' : activeRoute}`);

  const sidebarContent = (isCollapsed: boolean) => (
    <div className="flex h-full min-h-0 flex-col justify-between">
      <div className="min-h-0 flex flex-col">
        {/* Brand */}
        <div
          className={`flex h-14 shrink-0 items-center gap-2.5 border-b border-[var(--sidebar-border)] ${
            isCollapsed ? 'justify-center px-2' : 'px-4'
          }`}
        >
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] font-mono-tech text-xs font-semibold text-[var(--accent)]">
            AC
          </div>
          {!isCollapsed && (
            <span className="truncate text-sm font-semibold tracking-tight text-[var(--foreground)]">
              {t('app.name')}
            </span>
          )}
          {!isCollapsed && (
            <IconButton
              label={t('app.closeNavigation')}
              size="sm"
              className="ms-auto lg:hidden"
              onClick={() => setMobileMenuOpen(false)}
            >
              <X className="h-4 w-4" />
            </IconButton>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto p-2" aria-label={t('nav.mainNavigation')}>
          {NAV_GROUPS.map((group) => (
            <div key={group.titleKey} className="mb-2 last:mb-0">
              {isCollapsed ? (
                <div className="mx-2 my-2 h-px bg-[var(--sidebar-border)]" />
              ) : (
                <div className="px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-[var(--muted-foreground)]/70">
                  {t(group.titleKey)}
                </div>
              )}
              <ul className="space-y-1">
                {group.items.map(({ route, labelKey, icon: Icon }) => {
                  const active = activeRoute === route;
                  const item = (
                    <button
                      type="button"
                      onClick={() => handleNav(route)}
                      aria-current={active ? 'page' : undefined}
                      className={`flex w-full items-center rounded-xl transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sidebar)] ${
                        isCollapsed ? 'mx-auto h-9 w-9 justify-center' : 'gap-2.5 px-3 py-2'
                      } ${
                        active
                          ? 'bg-[color-mix(in_oklab,var(--primary)_12%,transparent)] text-[var(--primary)] ring-1 ring-[color-mix(in_oklab,var(--primary)_30%,transparent)]'
                          : 'text-[var(--muted-foreground)] hover:bg-[color-mix(in_oklab,var(--surface-muted)_60%,transparent)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[var(--primary)]' : ''}`} />
                      {!isCollapsed && <span className="truncate text-sm font-medium">{t(labelKey)}</span>}
                    </button>
                  );
                  return (
                    <li key={route}>
                      {isCollapsed ? <Tooltip label={t(labelKey)}>{item}</Tooltip> : item}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      {/* Footer */}
      <div className="shrink-0 space-y-2 border-t border-[var(--sidebar-border)] p-3">
        {!isCollapsed && (
          <div className="px-1">
            <div className="truncate text-xs font-medium text-[var(--foreground)]">
              {user?.displayName || t('app.ownerFallback')}
            </div>
            <div className="truncate font-mono-tech text-xs text-[var(--muted-foreground)]">
              {user?.email}
            </div>
          </div>
        )}
        <div className={`flex items-center gap-2 ${isCollapsed ? 'flex-col' : ''}`}>
          {!isCollapsed && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
              className="flex-1"
            >
              {locale === 'ar' ? 'English' : 'العربية'}
            </Button>
          )}
          <IconButton
            label={t('app.signOut')}
            variant="danger"
            size="sm"
            onClick={() => void signOut()}
          >
            <LogOut className="h-3.5 w-3.5" />
          </IconButton>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[color-mix(in_oklab,var(--surface-muted)_45%,var(--canvas))] text-[var(--foreground)]">
      {/* Mobile backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar: fixed drawer on phones, in-flow column from lg up */}
      <aside
        className={`fixed inset-y-0 start-0 z-[110] flex shrink-0 flex-col border-e border-[var(--sidebar-border)] bg-[var(--sidebar)] p-2 transition-[width,transform] duration-300 ease-in-out lg:relative lg:translate-x-0 ${
          collapsed ? 'lg:w-[72px]' : 'lg:w-[228px]'
        } ${mobileMenuOpen ? 'w-64 translate-x-0' : '-translate-x-full rtl:translate-x-full lg:translate-x-0 rtl:lg:translate-x-0'}`}
      >
        {sidebarContent(collapsed)}
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-2">
        <header className="relative z-30 flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-[var(--border)]/60 bg-[var(--canvas)]/80 px-3 py-2 shadow-sm backdrop-blur-sm">
          <div className="flex min-w-0 items-center gap-2">
            <IconButton
              label={t('app.openNavigation')}
              className="lg:hidden"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu className="h-4 w-4" />
            </IconButton>
            <IconButton
              label={collapsed ? t('app.expandSidebar') : t('app.collapseSidebar')}
              className="hidden lg:inline-flex"
              onClick={() => setCollapsed((c) => !c)}
            >
              {collapsed ? <ChevronsRight className="h-4 w-4 rtl:rotate-180" /> : <ChevronsLeft className="h-4 w-4 rtl:rotate-180" />}
            </IconButton>
            <span className="truncate text-sm font-semibold tracking-tight text-[var(--foreground)]">
              {currentTitle}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <IconButton
              label={theme === 'dark' ? t('app.switchToLight') : t('app.switchToDark')}
              onClick={toggleTheme}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </IconButton>
            <Button size="sm" onClick={onOpenQuickAdd} className="h-8">
              <Plus className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">{t('nav.quickAdd')}</span>
            </Button>
          </div>
        </header>

        <main className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[var(--border)]/60 bg-[var(--canvas)] shadow-sm">
          <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4 lg:p-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
