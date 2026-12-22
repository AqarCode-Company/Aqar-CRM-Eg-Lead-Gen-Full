import { useMemo } from 'react';
import { ArrowUpRight, GitBranch, TrendingUp } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { formatNumber } from '@aqar/ui/formatting';
import { stageLabel } from '../../crm/stageLabels';
import type { DashboardMetrics } from '../../crm/crmService';
import type { ReferenceDataBundle } from '../../crm/types';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  Progress,
  Separator,
} from '@aqar/ui/primitives';

interface RevenueForecastWidgetProps {
  metrics: DashboardMetrics;
  refs: ReferenceDataBundle;
  onNavigateOpportunities: () => void;
  onSelectCompany: (companyId: string) => void;
}

export function RevenueForecastWidget({
  metrics,
  refs,
  onNavigateOpportunities,
  onSelectCompany,
}: RevenueForecastWidgetProps) {
  const { t, locale } = useI18n();
  const { forecast, primaryCurrency } = metrics;

  const stageNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of refs.pipelineStages) {
      if (!map.has(s.code)) {
        map.set(s.code, locale === 'ar' ? s.nameAr : s.nameEn);
      }
    }
    return map;
  }, [refs.pipelineStages, locale]);

  const maxStageWeighted = useMemo(() => {
    let max = 0;
    for (const st of forecast.byStage) {
      if (st.weightedValue > max) max = st.weightedValue;
      if (st.totalValue > max) max = st.totalValue;
    }
    return max || 1;
  }, [forecast.byStage]);

  const hasOpenDeals = forecast.openDealCount > 0;

  return (
    <Card className="crm-panel">
      <CardHeader className="flex-wrap gap-[var(--space-3)]">
        <div className="space-y-[var(--space-1)]">
          <div className="crm-row" data-wrap="false">
            <TrendingUp className="w-4 h-4 text-[var(--accent-text)]" />
            <CardTitle>{t('dashboard.forecastTitle')}</CardTitle>
          </div>
          <CardDescription>{t('dashboard.forecastSubtitle')}</CardDescription>
        </div>

        <Button variant="secondary" size="sm" onClick={onNavigateOpportunities}>
          <span>{t('nav.opportunities')}</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </Button>
      </CardHeader>

      <CardContent className="space-y-[var(--space-4)]">
        {/* Forecast Summary Tiles */}
        <div className="crm-grid-3">
          <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--canvas)] p-[var(--space-4)] space-y-[var(--space-2)]">
            <div className="text-xs text-[var(--muted-foreground)]">
              {t('dashboard.forecastWeightedOpen')}
            </div>
            <div className="text-xl font-semibold font-mono-tech tabular-nums text-[var(--accent-text)]">
              {formatNumber(forecast.weightedForecast)} {primaryCurrency}
            </div>
            <div className="text-2xs font-mono-tech tabular-nums text-[var(--muted-foreground)]">
              {t('dashboard.forecastAvgProbability')}: {formatNumber(forecast.avgWinProbability)}% ·{' '}
              {formatNumber(forecast.openDealCount)} {t('dashboard.forecastOpenDeals')}
            </div>
          </div>

          <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--canvas)] p-[var(--space-4)] space-y-[var(--space-2)]">
            <div className="text-xs text-[var(--muted-foreground)]">
              {t('dashboard.forecastCommitted')}
            </div>
            <div className="text-xl font-semibold font-mono-tech tabular-nums text-[var(--info-text)]">
              {formatNumber(forecast.committedForecast)} {primaryCurrency}
            </div>
            <div className="text-2xs text-[var(--muted-foreground)]">
              {t('dashboard.forecastCommittedHint')}
            </div>
          </div>

          <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--canvas)] p-[var(--space-4)] space-y-[var(--space-2)]">
            <div className="text-xs text-[var(--muted-foreground)]">
              {t('dashboard.forecastExpectedTotal')}
            </div>
            <div className="text-xl font-semibold font-mono-tech tabular-nums text-[var(--foreground)]">
              {formatNumber(forecast.expectedTotalWithWon)} {primaryCurrency}
            </div>
            <div className="text-2xs font-mono-tech tabular-nums text-[var(--muted-foreground)]">
              {t('dashboard.forecastBestCase')}: {formatNumber(forecast.bestCaseForecast)}{' '}
              {primaryCurrency}
            </div>
          </div>
        </div>

        {!hasOpenDeals ? (
          <EmptyState
            icon={GitBranch}
            title={t('dashboard.forecastNoDeals')}
            action={
              <Button variant="secondary" size="sm" onClick={onNavigateOpportunities}>
                {t('nav.opportunities')}
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-[var(--space-4)]">
            {/* Stage-Weighted Forecast Bars */}
            <div className="crm-stack lg:col-span-3" data-space="loose">
              <div className="text-xs font-semibold text-[var(--foreground)]">
                {t('dashboard.forecastByStageTitle')}
              </div>
              <div className="crm-stack rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--canvas)] p-[var(--space-4)]" data-space="loose">
                {forecast.byStage.map((st) => {
                  const stageText = stageLabel(st.stageCode, refs.pipelineStages, locale);
                  const pctOfMax = Math.round((st.weightedValue / maxStageWeighted) * 100);
                  const tone =
                    st.avgProbability >= 60
                      ? 'accent'
                      : st.avgProbability >= 35
                        ? 'info'
                        : 'warning';
                  return (
                    <div key={st.stageCode} className="space-y-[var(--space-2)]">
                      <div className="crm-row text-xs" data-wrap="false" data-justify="between">
                        <div className="crm-row min-w-0" data-wrap="false">
                          <span className="font-medium text-[var(--foreground)] truncate">
                            {stageText}
                          </span>
                          <span className="font-mono-tech tabular-nums text-2xs text-[var(--muted-foreground)]">
                            {formatNumber(st.dealCount)} · {formatNumber(st.avgProbability)}%
                          </span>
                        </div>
                        <div className="font-mono-tech tabular-nums text-end shrink-0">
                          <span className="text-[var(--foreground)] font-medium">
                            {formatNumber(st.weightedValue)}
                          </span>
                          <span className="text-[var(--muted-foreground)]">
                            {' '}
                            / {formatNumber(st.totalValue)} {primaryCurrency}
                          </span>
                        </div>
                      </div>
                      <Progress value={pctOfMax} max={100} tone={tone} label={stageText} />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Top Actionable Open Deals */}
            <div className="crm-stack lg:col-span-2" data-space="loose">
              <div className="text-xs font-semibold text-[var(--foreground)]">
                {t('dashboard.forecastTopDeals')}
              </div>
              {forecast.topDeals.length === 0 ? (
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--canvas)] p-[var(--space-4)] text-xs text-[var(--muted-foreground)]">
                  {t('dashboard.forecastAddValuesHint')}
                </div>
              ) : (
                <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--canvas)] divide-y divide-[var(--border)]">
                  {forecast.topDeals.map((deal) => (
                    <button
                      key={deal.id}
                      type="button"
                      onClick={() => onSelectCompany(deal.companyId)}
                      className="w-full p-[var(--space-4)] text-start hover:bg-[var(--surface-secondary)]/60 transition-colors duration-150 flex items-center justify-between gap-[var(--space-3)] cursor-pointer first:rounded-t-[var(--radius-card)] last:rounded-b-[var(--radius-card)]"
                    >
                      <div className="min-w-0 space-y-[var(--space-1)]">
                        <div className="text-xs font-semibold text-[var(--foreground)] truncate">
                          {deal.companyName}
                        </div>
                        <div className="text-2xs text-[var(--muted-foreground)] truncate">
                          {stageLabel(deal.stageCode, refs.pipelineStages, locale)} ·{' '}
                          {formatNumber(deal.probability)}%
                        </div>
                      </div>
                      <div className="text-end shrink-0">
                        <div className="text-xs font-semibold font-mono-tech tabular-nums text-[var(--accent-text)]">
                          {formatNumber(deal.weightedValue)} {deal.currency}
                        </div>
                        <div className="text-2xs font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                          / {formatNumber(deal.estimatedValue)}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </CardContent>

      <Separator />
      <CardFooter className="pt-[var(--space-0)] border-t-[var(--space-0)] text-2xs text-[var(--muted-foreground)]">
        <span>
          {t('dashboard.forecastValuedDeals')}:{' '}
          <strong className="font-mono-tech tabular-nums text-[var(--foreground)]">
            {formatNumber(forecast.valuedOpenDealCount)} / {formatNumber(forecast.openDealCount)}
          </strong>
        </span>
        <span className="font-mono-tech tabular-nums">
          {t('dashboard.wonRevenue')}: {formatNumber(metrics.wonRevenue)} {primaryCurrency}
        </span>
      </CardFooter>
    </Card>
  );
}
