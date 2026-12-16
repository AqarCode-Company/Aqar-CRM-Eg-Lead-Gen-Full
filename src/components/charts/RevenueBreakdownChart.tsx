import { useMemo, useState } from 'react';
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
                  <CartesianGrid stroke="#25221d" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="name"
                    stroke="#948e85"
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: '#25221d' }}
                  />
                  <YAxis
                    stroke="#948e85"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(val: number) => formatNumber(val)}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                    contentStyle={{
                      backgroundColor: '#15120e',
                      borderColor: '#25221d',
                      borderRadius: '8px',
                      color: '#f6f3ee',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown) => [
                      `${formatNumber(typeof value === 'number' ? value : Number(value) || 0)} ${metrics.primaryCurrency}`,
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: '#948e85' }} />
                  <Bar
                    dataKey="estimatedValue"
                    name={t('opportunities.estimatedValue')}
                    fill="#4ec983"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={44}
                  />
                  <Bar
                    dataKey="weightedValue"
                    name={t('dashboard.weightedValue')}
                    fill="#5ca2d6"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={44}
                  />
                </BarChart>
              ) : (
                <BarChart data={sectorData} margin={{ top: 10, right: 16, left: 4, bottom: 8 }}>
                  <CartesianGrid stroke="#25221d" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="name"
                    stroke="#948e85"
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: '#25221d' }}
                  />
                  <YAxis
                    stroke="#948e85"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(val: number) => formatNumber(val)}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                    contentStyle={{
                      backgroundColor: '#15120e',
                      borderColor: '#25221d',
                      borderRadius: '8px',
                      color: '#f6f3ee',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown) => [
                      `${formatNumber(typeof value === 'number' ? value : Number(value) || 0)} ${metrics.primaryCurrency}`,
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: '#948e85' }} />
                  <Bar
                    dataKey="openValue"
                    name={t('dashboard.pipelineValue')}
                    fill="#5ca2d6"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={44}
                  />
                  <Bar
                    dataKey="wonValue"
                    name={t('dashboard.wonRevenue')}
                    fill="#4ec983"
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
