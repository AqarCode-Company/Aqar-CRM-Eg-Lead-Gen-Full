import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { motion, MotionConfig, useReducedMotion } from 'motion/react';
import { lazyView } from './lib/lazyView';
import { DURATION, EASE_OUT } from './lib/motion';
import { ViewBoundary } from './components/feedback/ViewBoundary';
import type { ComponentType } from 'react';
import { ErrorBoundary } from './components/feedback/ErrorBoundary';
import { ToastProvider } from './components/feedback/ToastContext';
import { AppShell } from './components/layout/AppShell';
import type { NavRoute } from './components/layout/AppShell';
import { LoadingState, SegmentedControl } from './components/ui/Primitives';
import { AuthProvider, useAuth } from './firebase/AuthProvider';
import { I18nProvider, useI18n } from './i18n/I18nContext';
import { TenantProvider } from '@aqar/tenant-context';
import { formatAppError } from './lib/errors';
import type { CompanyFilterParams, ReferenceDataBundle, Workspace } from './types/crm';

// Route screens are separate chunks. Heavy route-only dependencies (charts,
// spreadsheet parsing, and their transitive dependencies) stay out of the
// initial dashboard bundle until the corresponding route is opened.
const ActivitiesView = lazyView(() =>
  import('./features/activities/ActivitiesView').then((module) => ({
    default: module.ActivitiesView,
  })),
);
const PrivacyPolicyPage = lazyView(() =>
  import('./legal/PrivacyPolicy').then((module) => ({ default: module.PrivacyPolicy })),
);
const TermsPage = lazyView(() =>
  import('./legal/Terms').then((module) => ({ default: module.Terms })),
);
const DataDeletionPage = lazyView(() =>
  import('./legal/DataDeletion').then((module) => ({ default: module.DataDeletion })),
);
const DataDeletionConfirmedPage = lazyView(() =>
  import('./legal/DataDeletionConfirmed').then((module) => ({
    default: module.DataDeletionConfirmed,
  })),
);

const ChannelSyncView = lazyView(() =>
  import('./features/channels/ChannelSyncView').then((module) => ({ default: module.ChannelSyncView })),
);
const WorkMatchView = lazyView(() =>
  import('./features/matching/WorkMatchView').then((module) => ({ default: module.WorkMatchView })),
);
const WebsitesView = lazyView(() =>
  import('./features/websites/WebsitesLanding').then((module) => ({ default: module.WebsitesLanding })),
);
const WebsitePricing = lazyView(() =>
  import('./features/websites/WebsitePricing').then((module) => ({ default: module.WebsitePricing })),
);
const ProspectsView = lazyView(() =>
  import('./features/prospects/ProspectsView').then((module) => ({ default: module.ProspectsView })),
);
const LoginScreen = lazyView(() =>
  import('./features/auth/LoginScreen').then((module) => ({
    default: module.LoginScreen,
  })),
);
const AuthNotConfigured = lazyView(() =>
  import('./features/auth/AuthNotConfigured').then((module) => ({
    default: module.AuthNotConfigured,
  })),
);
const CompaniesView = lazyView(() =>
  import('./features/companies/CompaniesView').then((module) => ({
    default: module.CompaniesView,
  })),
);
const CompanyDetailView = lazyView(() =>
  import('./features/companies/CompanyDetailView').then((module) => ({
    default: module.CompanyDetailView,
  })),
);
const ContactsView = lazyView(() =>
  import('./features/contacts/ContactsView').then((module) => ({
    default: module.ContactsView,
  })),
);
const DashboardView = lazyView(() =>
  import('./features/dashboard/DashboardView').then((module) => ({
    default: module.DashboardView,
  })),
);
const ImportsView = lazyView(() =>
  import('./features/imports/ImportsView').then((module) => ({
    default: module.ImportsView,
  })),
);
const OpportunitiesView = lazyView(() =>
  import('./features/opportunities/OpportunitiesView').then((module) => ({
    default: module.OpportunitiesView,
  })),
);
const QuickAddDialog = lazyView(() =>
  import('./features/quick-add/QuickAddDialog').then((module) => ({
    default: module.QuickAddDialog,
  })),
);
const CompetitorsView = lazyView(() =>
  import('./features/competitors/CompetitorsView').then((module) => ({
    default: module.CompetitorsView,
  })),
);
const CompetitorInsightsView = lazyView(() =>
  import('./features/competitors/CompetitorInsightsView').then((module) => ({
    default: module.CompetitorInsightsView,
  })),
);
const CompetitorSettingsView = lazyView(() =>
  import('./features/competitors/CompetitorSettingsView').then((module) => ({
    default: module.CompetitorSettingsView,
  })),
);
const MarketIntelligenceView = lazyView(() =>
  import('./features/competitors/MarketIntelligenceView').then((module) => ({
    default: module.MarketIntelligenceView,
  })),
);
const CompetitorCompareView = lazyView(() =>
  import('./features/competitors/CompetitorCompareView').then((module) => ({
    default: module.CompetitorCompareView,
  })),
);
const SocialView = lazyView(() =>
  import('./features/social/SocialView').then((module) => ({
    default: module.SocialView,
  })),
);
const IdeasView = lazyView(() =>
  import('./features/ideas/IdeasView').then((module) => ({
    default: module.IdeasView,
  })),
);
const JobsView = lazyView(() =>
  import('./features/jobs/JobsView').then((module) => ({
    default: module.JobsView,
  })),
);
const CampaignsView = lazyView(() =>
  import('./features/campaigns/CampaignsView').then((module) => ({
    default: module.CampaignsView,
  })),
);
const AssistantView = lazyView(() =>
  import('./features/assistant/AssistantView').then((module) => ({
    default: module.AssistantView,
  })),
);
const AssistantWidget = lazyView(() =>
  import('./features/assistant/AssistantWidget').then((module) => ({
    default: module.AssistantWidget,
  })),
);
const CompetitorImportView = lazyView(() =>
  import('./features/competitors/CompetitorImportView').then((module) => ({
    default: module.CompetitorImportView,
  })),
);
const CompetitorsOverviewView = lazyView(() =>
  import('./features/competitors/CompetitorsOverviewView').then((module) => ({
    default: module.CompetitorsOverviewView,
  })),
);
const CompetitorDetailView = lazyView(() =>
  import('./features/competitors/CompetitorDetailView').then((module) => ({
    default: module.CompetitorDetailView,
  })),
);
const ReportsView = lazyView(() =>
  import('./features/reports/ReportsView').then((module) => ({
    default: module.ReportsView,
  })),
);
const StyleGuideView = lazyView(() =>
  import('./features/style/StyleGuideView').then((module) => ({
    default: module.StyleGuideView,
  })),
);
const SettingsView = lazyView(() =>
  import('./features/settings/SettingsView').then((module) => ({
    default: module.SettingsView,
  })),
);

function RouteLoadingFallback() {
  return (
    <div className="crm-stack" data-space="loose" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Loading page</span>
      <LoadingState rows={5} />
    </div>
  );
}

/**
 * The URL is the address of a screen, so a link, a reload and the back button all land
 * where they say. Routes are read once on mount and pushed on every navigation.
 */
const ROUTE_PATHS: Record<NavRoute, string> = {
  dashboard: '/',
  prospects: '/prospects',
  ideas: '/ideas',
  companies: '/companies',
  contacts: '/contacts',
  opportunities: '/opportunities',
  activities: '/activities',
  'follow-ups': '/follow-ups',
  imports: '/imports',
  competitors: '/competitors',
  assistant: '/assistant',
  campaigns: '/campaigns',
  jobs: '/jobs',
  social: '/social',
  websites: '/websites',
  channels: '/channels',
  matching: '/matching',
  reports: '/reports',
  settings: '/settings',
  style: '/style',
};

const PATH_ROUTES = new Map(Object.entries(ROUTE_PATHS).map(([route, path]) => [path, route as NavRoute]));

function readLocation(): {
  route: NavRoute;
  companyId: string | null;
  competitorId: string | null;
  websitePricing: boolean;
} {
  const parts = window.location.pathname.split('/').filter(Boolean);
  const route = PATH_ROUTES.get(`/${parts[0] ?? ''}`) ?? 'dashboard';
  const companyId = route === 'companies' && parts[1] ? decodeURIComponent(parts[1]) : null;
  const competitorId =
    route === 'competitors' && parts[1] ? decodeURIComponent(parts[1]) : null;
  return { route, companyId, competitorId, websitePricing: route === 'websites' && parts[1] === 'pricing' };
}

function locationPath(
  route: NavRoute,
  companyId: string | null,
  competitorId: string | null,
  websitePricing: boolean,
): string {
  if (route === 'websites' && websitePricing) return '/websites/pricing';
  if (route === 'companies' && companyId) return `/companies/${encodeURIComponent(companyId)}`;
  if (route === 'competitors' && competitorId)
    return `/competitors/${encodeURIComponent(competitorId)}`;
  return ROUTE_PATHS[route];
}

function AuthenticatedWorkspace() {
  const { user, authReady, authConfigured } = useAuth();
  const { t, locale } = useI18n();
  const canAnimateRoutes = useReducedMotion() === false;

  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [refs, setRefs] = useState<ReferenceDataBundle | null>(null);
  const [bootError, setBootError] = useState<unknown>(null);

  const initialLocation = typeof window === 'undefined' ? null : readLocation();
  const [route, setRoute] = useState<NavRoute>(initialLocation?.route ?? 'dashboard');
  const [websitePricing, setWebsitePricing] = useState(initialLocation?.websitePricing ?? false);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(
    initialLocation?.companyId ?? null,
  );
  const [selectedCompetitorId, setSelectedCompetitorId] = useState<string | null>(
    initialLocation?.competitorId ?? null,
  );
  const [companyFilters, setCompanyFilters] = useState<CompanyFilterParams>({});
  const [competitorView, setCompetitorView] = useState<
    'directory' | 'overview' | 'import' | 'compare' | 'intelligence' | 'insights' | 'settings'
  >('directory');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  // Keep the address bar in step with the screen, without adding a history entry for a
  // render that did not change the address.
  useEffect(() => {
    const next = locationPath(route, selectedCompanyId, selectedCompetitorId, websitePricing);
    if (window.location.pathname !== next) {
      window.history.pushState(
        { route, companyId: selectedCompanyId, competitorId: selectedCompetitorId },
        '',
        next,
      );
    }
  }, [route, selectedCompanyId, selectedCompetitorId, websitePricing]);

  // The back and forward buttons re-read the address instead of keeping private state.
  useEffect(() => {
    const onPopState = () => {
      const next = readLocation();
      setRoute(next.route);
      setWebsitePricing(next.websitePricing);
      setSelectedCompanyId(next.companyId);
      setSelectedCompetitorId(next.competitorId);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshRefs = useCallback(async () => {
    if (!user) return;
    const { fetchReferenceData } = await import('./services/crmService');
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
    // Authenticated identity is already available locally. Render the shell with
    // conservative workspace defaults while the authoritative workspace and
    // reference data load; route content stays behind its data-ready boundary.
    const provisionalWorkspace: Workspace = {
      id: user.uid,
      ownerId: user.uid,
      ownerEmail: user.email || 'owner@aqarcode.local',
      ownerName: user.displayName || user.email?.split('@')[0] || 'Owner',
      locale: 'ar',
      timezone: 'Africa/Cairo',
      pageSize: 50,
      seededVersion: 0,
      createdAt: null,
      updatedAt: null,
    };
    setWorkspace(provisionalWorkspace);
    setRefs(null);

    (async () => {
      try {
        setBootError(null);
        // Bootstrap services are not needed to paint the authenticated shell. Load
        // them after the provisional shell is scheduled so their parse/compile work
        // does not inflate the initial application entry chunk.
        const [{ ensureWorkspaceAndSeed }, { fetchReferenceData }] = await Promise.all([
          import('./services/seedService'),
          import('./services/crmService'),
        ]);
        const ws = await ensureWorkspaceAndSeed(
          user.uid,
          user.email || 'owner@aqarcode.local',
          user.displayName || 'Mostafa Said',
        );
        // The authenticated shell does not depend on reference collections. Mount it as
        // soon as the workspace is known, then let the active route wait behind its own
        // stable loading boundary while the six reference collections are fetched.
        if (cancelled) return;
        setWorkspace(ws);

        const bundle = await fetchReferenceData(user.uid);
        if (!cancelled) setRefs(bundle);
      } catch (err) {
        if (!cancelled) {
          // The message never reaches the screen raw: a payload from the service is a JSON dump the
          // owner cannot act on, so it is said in his language like every other failure.
          setBootError(err);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  if (!authReady) {
    return (
      <div className="min-h-dvh bg-[var(--canvas)] p-6 flex items-center justify-center">
        <div className="crm-stack w-full max-w-md text-center" data-space="loose">
          <div className="text-sm text-[var(--muted-foreground)]">{t('common.loading')}</div>
          <LoadingState rows={3} />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <ViewBoundary where="route">
      <Suspense fallback={<RouteLoadingFallback />}>
        {authConfigured ? <LoginScreen /> : <AuthNotConfigured />}
      </Suspense>
      </ViewBoundary>
    );
  }

  if (bootError) {
    return (
      <div className="min-h-dvh bg-[var(--canvas)] p-6 flex items-center justify-center">
        <div className="crm-stack max-w-lg w-full rounded-xl border border-[var(--error)]/40 bg-[var(--surface)] p-6" data-space="loose">
          <h2 className="text-base font-semibold text-[var(--error-text)]">{t('common.error')}</h2>
          <p className="text-sm leading-6 text-[var(--muted-foreground)] break-words">
            {formatAppError(bootError, locale)}
          </p>
        </div>
      </div>
    );
  }

  if (!workspace || workspace.ownerId !== user.uid) {
    return (
      <div className="min-h-dvh bg-[var(--canvas)] p-6 flex items-center justify-center">
        <div className="crm-stack w-full max-w-md text-center" data-space="loose">
          <div className="text-sm text-[var(--muted-foreground)]">{t('app.loadingWorkspace')}</div>
          <LoadingState rows={4} />
        </div>
      </div>
    );
  }

  const handleNavigate = (next: NavRoute) => {
    setWebsitePricing(false);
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
    <TenantProvider workspace={workspace}>
      <AppShell
        activeRoute={route}
        onNavigate={handleNavigate}
        onOpenQuickAdd={() => setQuickAddOpen(true)}
        onSelectCompany={handleSelectCompany}
        refreshTick={refreshTick}
      >
        <Suspense fallback={<RouteLoadingFallback />}>
          {/* The route's own boundary: a view that throws leaves the sidebar, the header and the rest of
              the app usable, and the reader can move to another screen instead of losing the tab. */}
          <motion.div
            key={`${route}:${selectedCompanyId ?? ''}:${selectedCompetitorId ?? ''}:${websitePricing}`}
            initial={{ opacity: 0, y: canAnimateRoutes ? 6 : 0 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: canAnimateRoutes ? DURATION.route : 0, ease: EASE_OUT }}
          >
          <ViewBoundary where={`route:${route}`}>
          {!refs ? (
            route === 'opportunities' ? (
              <div className="crm-page-stack">
                <header className="crm-page-header">
                  <div className="crm-page-header-text">
                    <h1 className="crm-page-title break-words">{t('opportunities.title')}</h1>
                    <p className="crm-page-subtitle break-words">{t('opportunities.subtitle')}</p>
                  </div>
                </header>
                <RouteLoadingFallback />
              </div>
            ) : (
              <RouteLoadingFallback />
            )
          ) : (
            <>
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

          {route === 'competitors' &&
            (selectedCompetitorId ? (
              <CompetitorDetailView
                competitorId={selectedCompetitorId}
                onBack={() => setSelectedCompetitorId(null)}
                refreshTick={refreshTick}
              />
            ) : (
              <div className="crm-page-stack">
                <div className="max-w-full min-w-0 overflow-x-auto">
                  <SegmentedControl
                    options={[
                      { value: 'directory', label: t('competitors.viewDirectory') },
                      { value: 'overview', label: t('competitors.viewOverview') },
                      { value: 'import', label: t('competitors.viewImport') },
                      { value: 'compare', label: t('competitors.viewCompare') },
                      { value: 'intelligence', label: t('competitors.viewIntel') },
                      { value: 'insights', label: t('competitors.viewInsights') },
                      { value: 'settings', label: t('competitors.viewSettings') },
                    ]}
                    value={competitorView}
                    onChange={setCompetitorView}
                  />
                </div>
                {competitorView === 'insights' ? (
                  <CompetitorInsightsView refreshTick={refreshTick} />
                ) : competitorView === 'settings' ? (
                  <CompetitorSettingsView refreshTick={refreshTick} />
                ) : competitorView === 'intelligence' ? (
                  <MarketIntelligenceView refreshTick={refreshTick} refs={refs} />
                ) : competitorView === 'compare' ? (
                  <CompetitorCompareView refreshTick={refreshTick} />
                ) : competitorView === 'import' ? (
                  <CompetitorImportView onImported={bumpRefresh} />
                ) : competitorView === 'directory' ? (
                  <CompetitorsView
                    onOpenCompetitor={(id) => {
                      setSelectedCompetitorId(id);
                      bumpRefresh();
                    }}
                    refreshTick={refreshTick}
                  />
                ) : (
                  <CompetitorsOverviewView
                    onOpenCompetitor={(id) => setSelectedCompetitorId(id)}
                    refreshTick={refreshTick}
                  />
                )}
              </div>
            ))}

          {route === 'prospects' && <ProspectsView />}
          {route === 'websites' && (websitePricing ? <WebsitePricing key={user.uid} timezone={workspace.timezone} /> : <WebsitesView />)}

          {route === 'channels' && <ChannelSyncView timezone={workspace.timezone} />}
          {route === 'matching' && <WorkMatchView timezone={workspace.timezone} />}

          {route === 'ideas' && <IdeasView />}

          {route === 'assistant' && <AssistantView />}

          {route === 'campaigns' && <CampaignsView />}

          {route === 'jobs' && <JobsView />}

          {route === 'social' && <SocialView />}

          {route === 'reports' && <ReportsView timezone={workspace.timezone} />}

          {route === 'style' && <StyleGuideView />}

          {route === 'settings' && (
            <SettingsView
              workspace={workspace}
              refs={refs}
              onWorkspaceUpdated={setWorkspace}
              onRefsChanged={refreshRefs}
            />
          )}
            </>
          )}
          </ViewBoundary>
          </motion.div>
        </Suspense>
      </AppShell>

      <Suspense fallback={null}>
        <AssistantWidget />
      </Suspense>

      {quickAddOpen && refs && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}
    </TenantProvider>
  );
}

/**
 * The public pages. They are read by people with no account at all: a Meta reviewer, a visitor, or
 * someone following a data deletion link. They render outside AuthProvider so a login screen can
 * never stand between them and the page.
 */
const PUBLIC_PAGES: Record<string, ComponentType> = {
  '/privacy-policy': PrivacyPolicyPage,
  '/terms': TermsPage,
  '/data-deletion': DataDeletionPage,
  '/data-deletion/confirmed': DataDeletionConfirmedPage,
};

export default function App() {
  const path = (window.location.pathname.replace(/\/+$/, '') || '/').toLowerCase();
  const PublicPage = PUBLIC_PAGES[path];
  return (
    <MotionConfig reducedMotion="user">
      {PublicPage ? (
        <ErrorBoundary>
          <I18nProvider>
            <Suspense fallback={<div className="min-h-dvh bg-[var(--canvas)]" />}>
              <PublicPage />
            </Suspense>
          </I18nProvider>
        </ErrorBoundary>
      ) : (
        <ErrorBoundary>
          <I18nProvider>
            <ToastProvider>
              <AuthProvider>
                <AuthenticatedWorkspace />
              </AuthProvider>
            </ToastProvider>
          </I18nProvider>
        </ErrorBoundary>
      )}
    </MotionConfig>
  );
}
