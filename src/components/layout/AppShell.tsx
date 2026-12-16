import React, { useEffect, useState } from 'react';
import {
  Activity as ActivityIcon,
  BarChart3,
  Building2,
  CalendarClock,
  FileSpreadsheet,
  GitBranch,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { Button } from '../ui/Primitives';
import { IconButton } from '../ui/Controls';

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

const NAV_ITEMS: Array<{
  route: NavRoute;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { route: 'dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard },
  { route: 'companies', labelKey: 'nav.companies', icon: Building2 },
  { route: 'contacts', labelKey: 'nav.contacts', icon: Users },
  { route: 'opportunities', labelKey: 'nav.opportunities', icon: GitBranch },
  { route: 'follow-ups', labelKey: 'nav.followUps', icon: CalendarClock },
  { route: 'activities', labelKey: 'nav.activities', icon: ActivityIcon },
  { route: 'imports', labelKey: 'nav.imports', icon: FileSpreadsheet },
  { route: 'reports', labelKey: 'nav.reports', icon: BarChart3 },
  { route: 'settings', labelKey: 'nav.settings', icon: Settings },
];

export function AppShell({
  activeRoute,
  onNavigate,
  onOpenQuickAdd,
  children,
}: AppShellProps) {
  const { user, signOut } = useAuth();
  const { t, locale, setLocale } = useI18n();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenQuickAdd();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onOpenQuickAdd]);

  const handleNav = (route: NavRoute) => {
    onNavigate(route);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex items-center justify-between border-b border-[var(--sidebar-border)] px-4 h-14">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] shadow-xs flex items-center justify-center text-[var(--accent)] font-mono-tech text-xs font-semibold shrink-0">
              AC
            </div>
            <span className="text-sm font-semibold tracking-tight text-[var(--foreground)] truncate">
              {t('app.name')}
            </span>
          </div>
          <IconButton
            label={t('app.closeNavigation')}
            size="sm"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden"
          >
            <X className="w-4 h-4" />
          </IconButton>
        </div>

        <nav className="p-2.5 space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map(({ route, labelKey, icon: Icon }) => {
            const active = activeRoute === route;
            return (
              <button
                key={route}
                type="button"
                onClick={() => handleNav(route)}
                className={`w-full flex items-center gap-2.5 rounded-xl px-3 h-9 text-sm font-medium transition-all duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--sidebar)] ${
                  active
                    ? 'bg-[color-mix(in_oklab,var(--primary)_12%,transparent)] text-[var(--primary)] ring-1 ring-[color-mix(in_oklab,var(--primary)_30%,transparent)]'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[color-mix(in_oklab,var(--surface-muted)_60%,transparent)]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[var(--primary)]' : 'text-[var(--muted-foreground)]'
                  }`}
                />
                <span className="truncate">{t(labelKey)}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-[var(--sidebar-border)] p-3 space-y-2.5">
        <div className="px-1">
          <div className="text-xs font-medium text-[var(--foreground)] truncate">
            {user?.displayName || 'Owner'}
          </div>
          <div className="text-xs text-[var(--muted-foreground)] truncate font-mono-tech">
            {user?.email}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')}
            className="flex-1"
          >
            {locale === 'ar' ? 'English' : 'العربية'}
          </Button>
          <IconButton
            label={t('app.signOut')}
            variant="danger"
            size="sm"
            onClick={() => void signOut()}
          >
            <LogOut className="w-3.5 h-3.5" />
          </IconButton>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--canvas)] text-[var(--foreground)] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 border-e border-[var(--sidebar-border)] bg-[var(--sidebar)] sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] h-full border-e border-[var(--sidebar-border)] bg-[var(--sidebar)] shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 border-b border-[var(--border)]/70 bg-[var(--canvas)]/80 backdrop-blur-md px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <IconButton
              label={t('app.openNavigation')}
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden -ms-2"
            >
              <Menu className="w-5 h-5" />
            </IconButton>
            <span className="text-sm font-semibold tracking-tight text-[var(--foreground)] truncate">
              {t(`nav.${activeRoute === 'follow-ups' ? 'followUps' : activeRoute}`)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              onClick={onOpenQuickAdd}
              className="h-9"
              title="Ctrl+K / Cmd+K"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{t('nav.quickAdd')}</span>
              <span className="hidden sm:inline text-[11px] font-mono-tech opacity-75" dir="ltr">
                ⌘K
              </span>
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1380px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
