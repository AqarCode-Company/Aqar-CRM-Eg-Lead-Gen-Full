import { lazy, Suspense, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { DURATION, useMotionPrefs } from '@aqar/ui';
import { SectionBoundary } from '../feedback/SectionBoundary';
import { formatAppError } from '@aqar/shared-utils';
import { CardTitle } from '@aqar/ui/primitives';
import { Building2, Plus, Upload } from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { stageLabel } from '../crm/stageLabels';
import { formatDateTime, formatNumber } from '@aqar/ui/formatting';
import { createAbortableRequestController, createRequestSequenceGuard } from '@aqar/shared-utils';
import { DashboardMetrics, fetchDashboardMetrics } from '../crm/crmService';
import type { CompanyFilterParams, ReferenceDataBundle } from '../crm/types';
type NavRoute = 'opportunities' | 'follow-ups' | 'imports' | 'activities' | 'reports';
const RevenueBreakdownChart = lazy(() =>
  import('./charts/RevenueBreakdownChart').then((module) => ({
    default: module.RevenueBreakdownChart,
  })),
);
const RevenueForecastWidget = lazy(() =>
  import('./charts/RevenueForecastWidget').then((module) => ({
    default: module.RevenueForecastWidget,
  })),
);
import { Button, Card, EmptyState, ErrorState, LoadingState, StatusText } from '@aqar/ui/primitives';
import { PageHeader } from '@aqar/ui/page-header';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';
import { websiteStatusLabel } from '../crm/companyLabels';

interface DashboardViewProps {
  refs: ReferenceDataBundle;
  timezone: string;
  onNavigate: (route: NavRoute) => void;
  onNavigateCompaniesWithFilter: (filters: CompanyFilterParams) => void;
  onSelectCompany: (companyId: string) => void;
  onOpenQuickAdd: () => void;
  refreshTick: number;
}

export function DashboardView({
  refs,
  timezone,
  onNavigate,
  onNavigateCompaniesWithFilter,
  onSelectCompany,
  onOpenQuickAdd,
  refreshTick,
}: DashboardViewProps) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { reduce } = useMotionPrefs();
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [requestGuard] = useState(createRequestSequenceGuard);
  const [requestAbort] = useState(createAbortableRequestController);

  const load = async () => {
    const signal = requestAbort.begin();
    if (!user) {
      setLoading(false);
      return;
    }
    const requestId = requestGuard.begin();
    setLoading(true);
    setError(null);
    try {
      const data = await fetchDashboardMetrics(user.uid, refs, 'ar', signal);
      if (!requestGuard.isCurrent(requestId)) return;
      setMetrics(data);
    } catch (err) {
      if (requestGuard.isCurrent(requestId)) {
        setError(formatAppError(err, locale, t('common.error')));
      }
    } finally {
      if (requestGuard.isCurrent(requestId)) setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    return () => {
      requestAbort.abort();
      requestGuard.invalidate();
    };
  }, [user?.uid, refreshTick]);

  if (loading) return <LoadingState rows={6} />;
  if (error || !metrics) {
    return (
      <ErrorState
        message={error || t('common.error')}
        onRetry={() => void load()}
        retryLabel={t('common.retry')}
      />
    );
  }

  const stageNameMap = new Map(
    refs.pipelineStages.map((s) => [s.code, locale === 'ar' ? s.nameAr : s.nameEn]),
  );

  const getRegionLabel = (item: DashboardMetrics['regionCounts'][number]) => {
    const governorate = item.filter.governorateId
      ? refs.regions.find((region) => region.id === item.filter.governorateId)
      : undefined;
    const city = item.filter.cityId
      ? refs.regions.find((region) => region.id === item.filter.cityId)
      : undefined;
    const name = (region: (typeof refs.regions)[number]) =>
      locale === 'ar' ? region.nameAr : region.nameEn;

    if (governorate && city) return `${name(governorate)} · ${name(city)}`;
    if (governorate && item.filter.search) return `${name(governorate)} · ${item.filter.search}`;
    if (governorate) return name(governorate);
    if (city) return name(city);
    return item.filter.search || (locale === 'ar' ? 'غير محدد' : 'Unspecified');
  };

  const kpis: Array<{
    label: string;
    value: number;
    tone?: 'accent' | 'warning' | 'error' | 'neutral';
    onClick: () => void;
  }> = [
    {
      label: t('dashboard.totalCompanies'),
      value: metrics.totalCompanies,
      tone: 'accent',
      onClick: () => onNavigateCompaniesWithFilter({}),
    },
    {
      label: t('dashboard.openOpportunities'),
      value: metrics.openOpportunitiesCount,
      tone: 'neutral',
      onClick: () => onNavigate('opportunities'),
    },
    {
      label: t('dashboard.addedThisWeek'),
      value: metrics.addedThisWeekCount,
      tone: 'neutral',
      onClick: () => onNavigateCompaniesWithFilter({}),
    },
    {
      label: t('dashboard.dueToday'),
      value: metrics.dueTodayCount,
      tone: metrics.dueTodayCount > 0 ? 'warning' : 'neutral',
      onClick: () => onNavigate('follow-ups'),
    },
    {
      label: t('dashboard.overdueFollowUps'),
      value: metrics.overdueCount,
      tone: metrics.overdueCount > 0 ? 'error' : 'neutral',
      onClick: () => onNavigate('follow-ups'),
    },
    {
      label: t('dashboard.upcoming7Days'),
      value: metrics.upcoming7DaysCount,
      tone: 'neutral',
      onClick: () => onNavigate('follow-ups'),
    },
  ];

  return (
    <div className="crm-page-stack">
      <PageHeader
        title={t('dashboard.title')}
        subtitle={t('dashboard.subtitle')}
        actions={
          <PageHeaderActions
            secondary={
              <Button variant="secondary" size="sm" onClick={() => onNavigate('imports')}>
                <Upload className="w-4 h-4" />
                <span>{t('nav.imports')}</span>
              </Button>
            }
            primary={
              <Button size="sm" onClick={onOpenQuickAdd}>
                <Plus className="w-4 h-4" />
                <span>{t('companies.addCompany')}</span>
              </Button>
            }
          />
        }
      />

      {/* Clickable KPI Strip */}
      <div className="crm-grid-6">
        {kpis.map((kpi, index) => {
          const valColor =
            kpi.tone === 'accent'
              ? 'text-[var(--accent-text)]'
              : kpi.tone === 'error'
                ? 'text-[var(--error-text)]'
                : kpi.tone === 'warning'
                  ? 'text-[var(--warning-text)]'
                  : 'text-[var(--foreground)]';
          return (
            <motion.div
              key={kpi.label}
              initial={{ opacity: 0, y: reduce ? 0 : 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: DURATION.entrance,
                delay: reduce ? 0 : index * 0.05,
                ease: [0.23, 1, 0.32, 1],
              }}
            >
              <Card onClick={kpi.onClick} className="crm-panel h-full">
                <div className="min-h-8 text-xs leading-snug text-[var(--muted-foreground)]">{kpi.label}</div>
                <div className={`text-2xl font-semibold tabular-nums font-mono-tech ${valColor}`}>
                  {formatNumber(kpi.value)}
                </div>
              </Card>
            </motion.div>
          );
        })}
      </div>

      {/* Revenue Breakdown Visualization (Recharts) */}
      <Suspense fallback={<LoadingState rows={2} />}>
        <RevenueBreakdownChart
          metrics={metrics}
          refs={refs}
          onNavigateOpportunities={() => onNavigate('opportunities')}
        />

        {/* Revenue Forecasting Widget. Its own boundary: a chart that throws leaves the numbers above
            it on screen instead of taking the page down. */}
        <SectionBoundary where="dashboard:forecast">
          <RevenueForecastWidget
            metrics={metrics}
            refs={refs}
            onNavigateOpportunities={() => onNavigate('opportunities')}
            onSelectCompany={onSelectCompany}
          />
        </SectionBoundary>
      </Suspense>

      {metrics.totalCompanies === 0 ? (
        <EmptyState
          icon={Building2}
          title={t('dashboard.noCompaniesYet')}
          description={t('dashboard.noCompaniesHint')}
          action={
            <div className="flex flex-wrap items-center justify-center gap-[var(--space-2)]">
              <Button size="sm" onClick={onOpenQuickAdd}>
                <Plus className="w-4 h-4" />
                <span>{t('nav.quickAdd')}</span>
              </Button>
              <Button variant="secondary" size="sm" onClick={() => onNavigate('imports')}>
                <Upload className="w-4 h-4" />
                <span>{t('nav.imports')}</span>
              </Button>
            </div>
          }
        />
      ) : (
        <div className="crm-grid-3">
          {/* Opportunities by Stage, inside its own boundary: a panel that throws keeps its card and the
              two beside it. */}
          <SectionBoundary where="dashboard:stages">
          <Card className="crm-panel">
            <CardTitle>
              {t('dashboard.opportunitiesByStage')}
            </CardTitle>
            {metrics.stageCounts.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">{t('common.noData')}</p>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {metrics.stageCounts.map((item) => (
                  <button
                    key={item.stageCode}
                    type="button"
                    onClick={() => onNavigateCompaniesWithFilter({ stageCode: item.stageCode })}
                    className="flex w-full items-center justify-between rounded-[var(--radius-card)] px-[var(--space-2)] py-[var(--space-3)] text-sm transition-colors duration-150 cursor-pointer hover:bg-[color-mix(in_oklab,var(--surface-secondary)_60%,transparent)] hover:text-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                  >
                    <span>{stageLabel(item.stageCode, refs.pipelineStages, locale)}</span>
                    <span className="font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                      {formatNumber(item.count)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </Card>
          </SectionBoundary>

          {/* Website Status Distribution */}
          <Card className="crm-panel">
            <CardTitle>
              {t('dashboard.websiteDistribution')}
            </CardTitle>
            {metrics.websiteCounts.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">{t('common.noData')}</p>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {metrics.websiteCounts.map((item) => (
                  <button
                    key={item.status}
                    type="button"
                    onClick={() => onNavigateCompaniesWithFilter({ websiteStatus: item.status })}
                    className="flex w-full items-center justify-between rounded-[var(--radius-card)] px-[var(--space-2)] py-[var(--space-3)] text-sm transition-colors duration-150 cursor-pointer hover:bg-[color-mix(in_oklab,var(--surface-secondary)_60%,transparent)] hover:text-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                  >
                    <span>{websiteStatusLabel(item.status, t, locale)}</span>
                    <span className="font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                      {formatNumber(item.count)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </Card>

          {/* Geographic Distribution */}
          <Card className="crm-panel">
            <CardTitle>
              {t('dashboard.geographicDistribution')}
            </CardTitle>
            {metrics.regionCounts.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">{t('common.noData')}</p>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {metrics.regionCounts.map((item) => (
                  <button
                    key={item.regionLabel}
                    type="button"
                    onClick={() => onNavigateCompaniesWithFilter(item.filter)}
                    className="flex w-full items-center justify-between rounded-[var(--radius-card)] px-[var(--space-2)] py-[var(--space-3)] text-sm transition-colors duration-150 cursor-pointer hover:bg-[color-mix(in_oklab,var(--surface-secondary)_60%,transparent)] hover:text-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                  >
                    <span className="truncate">{getRegionLabel(item)}</span>
                    <span className="font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                      {formatNumber(item.count)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Operational Feeds */}
      <div className="crm-grid-3">
        {/* Recent Activities */}
        <Card className="crm-panel">
          <div className="flex items-center justify-between">
            <CardTitle>
              {t('dashboard.recentActivities')}
            </CardTitle>
            <button
              type="button"
              onClick={() => onNavigate('activities')}
              className="rounded-[var(--radius-card)] text-xs text-[var(--accent-text)] hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--canvas)]"
            >
              {t('common.viewDetails')}
            </button>
          </div>
          {metrics.recentActivities.length === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)]">{t('common.noData')}</p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {metrics.recentActivities.slice(0, 5).map((act) => (
                <div key={act.id} className="py-[var(--space-3)] space-y-[var(--space-1)]">
                  <div className="text-xs font-medium text-[var(--foreground)] truncate">
                    {act.companyName} · {t(`activities.types.${act.type}`)}
                  </div>
                  <div className="text-xs text-[var(--muted-foreground)] truncate">
                    {act.summary}
                  </div>
                  <div className="text-2xs font-mono-tech text-[var(--muted-foreground)]">
                    {formatDateTime(act.occurredAt, locale, timezone)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Recent Imports */}
        <Card className="crm-panel">
          <div className="flex items-center justify-between">
            <CardTitle>
              {t('dashboard.recentImports')}
            </CardTitle>
            <button
              type="button"
              onClick={() => onNavigate('imports')}
              className="rounded-[var(--radius-card)] text-xs text-[var(--accent-text)] hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--canvas)]"
            >
              {t('common.viewDetails')}
            </button>
          </div>
          {metrics.recentImports.length === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)]">{t('common.noData')}</p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {metrics.recentImports.map((imp) => (
                <div key={imp.id} className="py-[var(--space-3)] flex items-center justify-between gap-[var(--space-3)]">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[var(--foreground)] truncate">
                      {imp.fileName}
                    </div>
                    <div className="text-2xs font-mono-tech text-[var(--muted-foreground)]">
                      +{imp.createdCount} / ~{imp.updatedCount} · {formatDateTime(imp.createdAt, locale, timezone)}
                    </div>
                  </div>
                  <StatusText
                    tone={
                      imp.status === 'completed'
                        ? 'success'
                        : imp.status === 'undone'
                          ? 'warning'
                          : 'neutral'
                    }
                  >
                    {t(`imports.statuses.${imp.status}`)}
                  </StatusText>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Recent Audit Changes */}
        <Card className="crm-panel">
          <div className="flex items-center justify-between">
            <CardTitle>
              {t('dashboard.recentChanges')}
            </CardTitle>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="rounded-[var(--radius-card)] text-xs text-[var(--accent-text)] hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--canvas)]"
            >
              {t('common.viewDetails')}
            </button>
          </div>
          {metrics.recentAuditLogs.length === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)]">{t('common.noData')}</p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {metrics.recentAuditLogs.slice(0, 5).map((log) => (
                <div key={log.id} className="py-[var(--space-3)] space-y-[var(--space-1)]">
                  <div className="text-xs font-medium text-[var(--foreground)]">
                    {log.action} · {log.entity}
                  </div>
                  <div className="text-2xs font-mono-tech text-[var(--muted-foreground)] truncate">
                    {log.actorLabel} · {formatDateTime(log.createdAt, locale, timezone)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
