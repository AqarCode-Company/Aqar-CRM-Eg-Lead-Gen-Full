import { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { DURATION } from '@aqar/ui';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { GitBranch } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { formatNumber } from '@aqar/ui/formatting';
import type { DashboardMetrics } from '../../crm/crmService';
import type { ReferenceDataBundle } from '../../crm/types';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ChartContainer,
  EmptyState,
  SegmentedControl,
} from '@aqar/ui/primitives';

/**
 * Recharts needs concrete colour strings, so the chart reads the live theme
 * tokens instead of carrying its own dark-only hex values. The observer keeps
 * it in step when the header toggle flips the `dark` class on <html>.
 */
function useChartPalette() {
  const [isDark, setIsDark] = useState(
    () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'),
  );

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    sync();
    return () => observer.disconnect();
  }, []);

  return useMemo(() => {
    const styles = getComputedStyle(document.documentElement);
    const read = (name: string) => styles.getPropertyValue(name).trim();
    return {
      grid: read('--chart-grid'),
      axis: read('--chart-axis'),
      tooltipBackground: read('--chart-tooltip-bg'),
      tooltipBorder: read('--chart-tooltip-border'),
      tooltipText: read('--chart-tooltip-text'),
      revenue: read('--chart-revenue'),
      profit: read('--chart-profit'),
    };
    // isDark is the dependency: it is what forces a re-read after a theme flip.
  }, [isDark]);
}

interface RevenueBreakdownChartProps {
  metrics: DashboardMetrics;
  refs: ReferenceDataBundle;
  onNavigateOpportunities: () => void;
}

type BreakdownMode = 'stage' | 'sector';

export function RevenueBreakdownChart({
  metrics,
  refs,
  onNavigateOpportunities,
}: RevenueBreakdownChartProps) {
  const { t, locale } = useI18n();
  const [mode, setMode] = useState<BreakdownMode>('stage');
  const palette = useChartPalette();

  const stageLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of refs.pipelineStages) {
      if (!map.has(s.code)) {
        map.set(s.code, locale === 'ar' ? s.nameAr : s.nameEn);
      }
    }
    return map;
  }, [refs.pipelineStages, locale]);

  const sectorLabelMap = useMemo(() => {
    return new Map(refs.sectors.map((s) => [s.id, locale === 'ar' ? s.nameAr : s.nameEn]));
  }, [refs.sectors, locale]);

  const stageData = useMemo(
    () =>
      metrics.revenueByStage.map((item) => ({
        name: stageLabelMap.get(item.stageCode) || item.stageCode,
        estimatedValue: item.estimatedValue,
        weightedValue: item.weightedValue,
      })),
    [metrics.revenueByStage, stageLabelMap],
  );

  const sectorData = useMemo(
    () =>
      metrics.revenueBySector.map((item) => ({
        name: sectorLabelMap.get(item.sectorId) || item.sectorId,
        openValue: item.openValue,
        wonValue: item.wonValue,
      })),
    [metrics.revenueBySector, sectorLabelMap],
  );

  const hasAnyRevenue =
    stageData.some((d) => d.estimatedValue > 0 || d.weightedValue > 0) ||
    sectorData.some((d) => d.openValue > 0 || d.wonValue > 0);
  const hasPresentedRevenueChart = useRef(false);
  const reduceMotion = useReducedMotion();
  const motionPreferenceReady = reduceMotion !== null;
  const animateChart =
    motionPreferenceReady && reduceMotion === false && hasAnyRevenue && !hasPresentedRevenueChart.current;

  useEffect(() => {
    if (motionPreferenceReady && hasAnyRevenue) hasPresentedRevenueChart.current = true;
  }, [hasAnyRevenue, motionPreferenceReady]);

  return (
    <Card className="crm-panel">
      <CardHeader className="flex-wrap gap-[var(--space-4)]">
        <div className="space-y-[var(--space-1)]">
          <CardTitle>{t('dashboard.revenueBreakdown')}</CardTitle>
          <CardDescription>{t('dashboard.revenueSubtitle')}</CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-[var(--space-4)]">
          <div className="flex flex-wrap items-center gap-[var(--space-4)] text-xs">
            <div>
              <div className="text-[var(--muted-foreground)]">{t('dashboard.pipelineValue')}</div>
              <div className="mt-[var(--space-1)] text-sm font-semibold font-mono-tech tabular-nums text-[var(--foreground)]">
                {formatNumber(metrics.totalPipelineRevenue)} {metrics.primaryCurrency}
              </div>
            </div>
            <div>
              <div className="text-[var(--muted-foreground)]">{t('dashboard.weightedValue')}</div>
              <div className="mt-[var(--space-1)] text-sm font-semibold font-mono-tech tabular-nums text-[var(--info-text)]">
                {formatNumber(metrics.weightedPipelineRevenue)} {metrics.primaryCurrency}
              </div>
            </div>
            <div>
              <div className="text-[var(--muted-foreground)]">{t('dashboard.wonRevenue')}</div>
              <div className="mt-[var(--space-1)] text-sm font-semibold font-mono-tech tabular-nums text-[var(--accent-text)]">
                {formatNumber(metrics.wonRevenue)} {metrics.primaryCurrency}
              </div>
            </div>
          </div>

          <SegmentedControl
            value={mode}
            onChange={setMode}
            options={[
              { value: 'stage', label: t('dashboard.byStage') },
              { value: 'sector', label: t('dashboard.bySector') },
            ]}
          />
        </div>
      </CardHeader>

      <CardContent>
        {!hasAnyRevenue ? (
          <EmptyState
            icon={GitBranch}
            title={t('dashboard.noRevenueData')}
            action={
              <Button variant="secondary" size="sm" onClick={onNavigateOpportunities}>
                {t('nav.opportunities')}
              </Button>
            }
          />
        ) : (
          <ChartContainer heightClass="h-72">
            <ResponsiveContainer width="100%" height="100%">
              {mode === 'stage' ? (
                <BarChart data={stageData} margin={{ top: 10, right: 16, left: 4, bottom: 8 }}>
                  <CartesianGrid stroke={palette.grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="name"
                    stroke={palette.axis}
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: palette.grid }}
                  />
                  <YAxis
                    stroke={palette.axis}
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(val: number) => formatNumber(val)}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                    contentStyle={{
                      backgroundColor: palette.tooltipBackground,
                      borderColor: palette.tooltipBorder,
                      borderRadius: '8px',
                      color: palette.tooltipText,
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown) => [
                      `${formatNumber(typeof value === 'number' ? value : Number(value) || 0)} ${metrics.primaryCurrency}`,
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: palette.axis }} />
                  <Bar
                    dataKey="estimatedValue"
                    name={t('opportunities.estimatedValue')}
                    fill={palette.revenue}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={44}
                    isAnimationActive={animateChart}
                    animationDuration={DURATION.data}
                    animationEasing="ease-out"
                  />
                  <Bar
                    dataKey="weightedValue"
                    name={t('dashboard.weightedValue')}
                    fill={palette.profit}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={44}
                    isAnimationActive={animateChart}
                    animationDuration={DURATION.data}
                    animationEasing="ease-out"
                  />
                </BarChart>
              ) : (
                <BarChart data={sectorData} margin={{ top: 10, right: 16, left: 4, bottom: 8 }}>
                  <CartesianGrid stroke={palette.grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="name"
                    stroke={palette.axis}
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: palette.grid }}
                  />
                  <YAxis
                    stroke={palette.axis}
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(val: number) => formatNumber(val)}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                    contentStyle={{
                      backgroundColor: palette.tooltipBackground,
                      borderColor: palette.tooltipBorder,
                      borderRadius: '8px',
                      color: palette.tooltipText,
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown) => [
                      `${formatNumber(typeof value === 'number' ? value : Number(value) || 0)} ${metrics.primaryCurrency}`,
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: palette.axis }} />
                  <Bar
                    dataKey="openValue"
                    name={t('dashboard.pipelineValue')}
                    fill={palette.profit}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={44}
                    isAnimationActive={animateChart}
                    animationDuration={DURATION.data}
                    animationEasing="ease-out"
                  />
                  <Bar
                    dataKey="wonValue"
                    name={t('dashboard.wonRevenue')}
                    fill={palette.revenue}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={44}
                    isAnimationActive={animateChart}
                    animationDuration={DURATION.data}
                    animationEasing="ease-out"
                  />
                </BarChart>
              )}
            </ResponsiveContainer>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  );
}
