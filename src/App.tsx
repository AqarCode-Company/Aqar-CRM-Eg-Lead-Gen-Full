import { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/feedback/ErrorBoundary';
import { ToastProvider } from './components/feedback/ToastContext';
import { AppShell, NavRoute } from './components/layout/AppShell';
import { LoadingState } from './components/ui/Primitives';
import { AuthProvider, useAuth } from './firebase/AuthProvider';
import { ActivitiesView } from './features/activities/ActivitiesView';
import { LoginScreen } from './features/auth/LoginScreen';
import { CompaniesView } from './features/companies/CompaniesView';
import { CompanyDetailView } from './features/companies/CompanyDetailView';
import { ContactsView } from './features/contacts/ContactsView';
import { DashboardView } from './features/dashboard/DashboardView';
import { ImportsView } from './features/imports/ImportsView';
import { OpportunitiesView } from './features/opportunities/OpportunitiesView';
import { QuickAddDialog } from './features/quick-add/QuickAddDialog';
import { ReportsView } from './features/reports/ReportsView';
import { SettingsView } from './features/settings/SettingsView';
import { I18nProvider, useI18n } from './i18n/I18nContext';
import { fetchReferenceData } from './services/crmService';
import { ensureWorkspaceAndSeed } from './services/seedService';
import type { CompanyFilterParams, ReferenceDataBundle, Workspace } from './types/crm';

/**
 * The URL is the address of a screen, so a link, a reload and the back button all land
 * where they say. Routes are read once on mount and pushed on every navigation.
 */
const ROUTE_PATHS: Record<NavRoute, string> = {
  dashboard: '/',
  companies: '/companies',
  contacts: '/contacts',
  opportunities: '/opportunities',
  activities: '/activities',
  'follow-ups': '/follow-ups',
  imports: '/imports',
  reports: '/reports',
  settings: '/settings',
};

const PATH_ROUTES = new Map(Object.entries(ROUTE_PATHS).map(([route, path]) => [path, route as NavRoute]));

function readLocation(): { route: NavRoute; companyId: string | null } {
  const parts = window.location.pathname.split('/').filter(Boolean);
  const route = PATH_ROUTES.get(`/${parts[0] ?? ''}`) ?? 'dashboard';
  const companyId = route === 'companies' && parts[1] ? decodeURIComponent(parts[1]) : null;
  return { route, companyId };
}

function locationPath(route: NavRoute, companyId: string | null): string {
  if (route === 'companies' && companyId) return `/companies/${encodeURIComponent(companyId)}`;
  return ROUTE_PATHS[route];
}

function AuthenticatedWorkspace() {
  const { user, authReady } = useAuth();
  const { t } = useI18n();

  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [refs, setRefs] = useState<ReferenceDataBundle | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  const initialLocation = typeof window === 'undefined' ? null : readLocation();
  const [route, setRoute] = useState<NavRoute>(initialLocation?.route ?? 'dashboard');
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(
    initialLocation?.companyId ?? null,
  );
  const [companyFilters, setCompanyFilters] = useState<CompanyFilterParams>({});
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  // Keep the address bar in step with the screen, without adding a history entry for a
  // render that did not change the address.
  useEffect(() => {
    const next = locationPath(route, selectedCompanyId);
    if (window.location.pathname !== next) {
      window.history.pushState({ route, companyId: selectedCompanyId }, '', next);
    }
  }, [route, selectedCompanyId]);

  // The back and forward buttons re-read the address instead of keeping private state.
  useEffect(() => {
    const onPopState = () => {
      const next = readLocation();
      setRoute(next.route);
      setSelectedCompanyId(next.companyId);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);


  const refreshRefs = useCallback(async () => {
    if (!user) return;
    const bundle = await fetchReferenceData(user.uid);
    setRefs(bundle);
  }, [user]);

  useEffect(() => {
    if (!authReady || !user) {
      setWorkspace(null);
      setRefs(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        setBootError(null);
        const ws = await ensureWorkspaceAndSeed(
          user.uid,
          user.email || 'owner@aqarcode.local',
          user.displayName || 'Mostafa Said',
        );
        const bundle = await fetchReferenceData(user.uid);
        if (!cancelled) {
          setWorkspace(ws);
          setRefs(bundle);
        }
      } catch (err) {
        if (!cancelled) {
          setBootError(err instanceof Error ? err.message : 'Failed to initialize workspace');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[var(--canvas)] p-6 flex items-center justify-center">
        <div className="w-full max-w-md space-y-3 text-center">
          <div className="text-sm text-[var(--muted-foreground)]">{t('common.loading')}</div>
          <LoadingState rows={3} />
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  if (bootError) {
    return (
      <div className="min-h-screen bg-[var(--canvas)] p-6 flex items-center justify-center">
        <div className="max-w-lg w-full rounded-xl border border-[var(--error)]/40 bg-[var(--surface)] p-6 space-y-3">
          <h2 className="text-base font-semibold text-[var(--error)]">{t('common.error')}</h2>
          <p className="text-xs font-mono-tech text-[var(--muted-foreground)] break-words">
            {bootError}
          </p>
        </div>
      </div>
    );
  }

  if (!workspace || !refs) {
    return (
      <div className="min-h-screen bg-[var(--canvas)] p-6 flex items-center justify-center">
        <div className="w-full max-w-md space-y-3 text-center">
          <div className="text-sm text-[var(--muted-foreground)]">{t('app.loadingWorkspace')}</div>
          <LoadingState rows={4} />
        </div>
      </div>
    );
  }

  const handleNavigate = (next: NavRoute) => {
    setRoute(next);
    setSelectedCompanyId(null);
  };

  const handleNavigateCompaniesWithFilter = (nextFilters: CompanyFilterParams) => {
    setCompanyFilters(nextFilters);
    setSelectedCompanyId(null);
    setRoute('companies');
  };

  const handleSelectCompany = (companyId: string) => {
    setSelectedCompanyId(companyId);
    setRoute('companies');
  };

  const bumpRefresh = () => setRefreshTick((x) => x + 1);

  return (
    <>
      <AppShell
        activeRoute={route}
        onNavigate={handleNavigate}
        onOpenQuickAdd={() => setQuickAddOpen(true)}
      >
        {route === 'dashboard' && (
          <DashboardView
            refs={refs}
            timezone={workspace.timezone}
            onNavigate={handleNavigate}
            onNavigateCompaniesWithFilter={handleNavigateCompaniesWithFilter}
            onSelectCompany={handleSelectCompany}
            onOpenQuickAdd={() => setQuickAddOpen(true)}
            refreshTick={refreshTick}
          />
        )}

        {route === 'companies' &&
          (selectedCompanyId ? (
            <CompanyDetailView
              companyId={selectedCompanyId}
              refs={refs}
              timezone={workspace.timezone}
              onBack={() => setSelectedCompanyId(null)}
              onDataChanged={bumpRefresh}
            />
          ) : (
            <CompaniesView
              refs={refs}
              pageSize={workspace.pageSize}
              timezone={workspace.timezone}
              initialFilters={companyFilters}
              onSelectCompany={handleSelectCompany}
              onDataChanged={bumpRefresh}
              refreshTick={refreshTick}
            />
          ))}

        {route === 'contacts' && (
          <ContactsView onSelectCompany={handleSelectCompany} refreshTick={refreshTick} />
        )}

        {route === 'opportunities' && (
          <OpportunitiesView
            refs={refs}
            onSelectCompany={handleSelectCompany}
            onDataChanged={bumpRefresh}
            refreshTick={refreshTick}
          />
        )}

        {(route === 'activities' || route === 'follow-ups') && (
          <ActivitiesView
            mode={route}
            timezone={workspace.timezone}
            onSelectCompany={handleSelectCompany}
            onDataChanged={bumpRefresh}
            refreshTick={refreshTick}
          />
        )}

        {route === 'imports' && (
          <ImportsView refs={refs} timezone={workspace.timezone} onDataChanged={bumpRefresh} />
        )}

        {route === 'reports' && <ReportsView timezone={workspace.timezone} />}

        {route === 'settings' && (
          <SettingsView
            workspace={workspace}
            refs={refs}
            onWorkspaceUpdated={setWorkspace}
            onRefsChanged={refreshRefs}
          />
        )}
      </AppShell>

      <QuickAddDialog
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        refs={refs}
        onOpenExisting={handleSelectCompany}
        onCreated={(companyId, openDetail) => {
          bumpRefresh();
          if (openDetail) {
            handleSelectCompany(companyId);
          }
        }}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <I18nProvider>
        <ToastProvider>
          <AuthProvider>
            <AuthenticatedWorkspace />
          </AuthProvider>
        </ToastProvider>
      </I18nProvider>
    </ErrorBoundary>
  );
}
