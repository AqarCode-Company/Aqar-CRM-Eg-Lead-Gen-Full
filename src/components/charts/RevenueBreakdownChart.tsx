import { useEffect, useMemo, useState } from 'react';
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
import { useI18n } from '../../i18n/I18nContext';
import { formatNumber } from '../../lib/formatting';
import type { DashboardMetrics } from '../../services/crmService';
import type { ReferenceDataBundle } from '../../types/crm';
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
} from '../ui/Primitives';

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
    const read = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback;
    return {
      grid: read('--border', '#25221d'),
      axis: read('--muted-foreground', '#948e85'),
      tooltipBackground: read('--surface', '#15120e'),
      tooltipBorder: read('--border', '#25221d'),
      tooltipText: read('--foreground', '#f6f3ee'),
      revenue: read('--accent', '#4ec983'),
      profit: read('--info', '#5ca2d6'),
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

  return (
    <Card className="p-5 space-y-4">
      <CardHeader className="flex-wrap gap-4">
        <div className="space-y-1">
          <CardTitle>{t('dashboard.revenueBreakdown')}</CardTitle>
          <CardDescription>{t('dashboard.revenueSubtitle')}</CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex flex-wrap items-center gap-5 text-xs">
            <div>
              <div className="text-[var(--muted-foreground)]">{t('dashboard.pipelineValue')}</div>
              <div className="mt-0.5 text-sm font-semibold font-mono-tech tabular-nums text-[var(--foreground)]">
                {formatNumber(metrics.totalPipelineRevenue)} {metrics.primaryCurrency}
              </div>
            </div>
            <div>
              <div className="text-[var(--muted-foreground)]">{t('dashboard.weightedValue')}</div>
              <div className="mt-0.5 text-sm font-semibold font-mono-tech tabular-nums text-[var(--info)]">
                {formatNumber(metrics.weightedPipelineRevenue)} {metrics.primaryCurrency}
              </div>
            </div>
            <div>
              <div className="text-[var(--muted-foreground)]">{t('dashboard.wonRevenue')}</div>
              <div className="mt-0.5 text-sm font-semibold font-mono-tech tabular-nums text-[var(--accent)]">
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
                  />
                  <Bar
                    dataKey="weightedValue"
                    name={t('dashboard.weightedValue')}
                    fill={palette.profit}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={44}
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
                  />
                  <Bar
                    dataKey="wonValue"
                    name={t('dashboard.wonRevenue')}
                    fill={palette.revenue}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={44}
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
