'use client';

import { useEffect, useState } from 'react';
import { ChartNoAxesCombined } from 'lucide-react';
import { callApi, type MarketPerformanceRow } from '@aqar/api-client';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { Table } from '@aqar/ui/controls';
import { EmptyState, ErrorState, LoadingState } from '@aqar/ui/primitives';
import { SectionCard } from '@aqar/ui/workspace';
import { useScope } from '@aqar/ui/shell/scope';

export function MarketPerformancePanel() {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { market, place } = useScope();
  const [rows, setRows] = useState<MarketPerformanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setRows([]);
    setError(null);
    if (!user) { setLoading(false); return () => controller.abort(); }
    setLoading(true);
    void callApi<{ sectors: MarketPerformanceRow[] }>('market-performance', { market, place }, controller.signal)
      .then(result => { if (!controller.signal.aborted) setRows(result.sectors); })
      .catch(err => { if (!controller.signal.aborted) setError(formatAppError(err, locale)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [user?.uid, market, place, locale, attempt]);

  const number = new Intl.NumberFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-EG-u-nu-latn');
  const percent = new Intl.NumberFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-EG-u-nu-latn', { style: 'percent', maximumFractionDigits: 1 });
  if (loading) return <LoadingState rows={4} />;
  if (error) return <ErrorState message={error} onRetry={() => setAttempt(n => n + 1)} retryLabel={t('common.retry')} />;
  return <SectionCard title={t('reports.marketTab')}>
    <p className="text-sm text-[var(--muted-foreground)]">{t('reports.marketDefinition')}</p>
    {rows.length === 0 ? <EmptyState icon={ChartNoAxesCombined} title={t('common.noData')} description={t('reports.marketEmpty')} /> : (
      <Table className="text-start text-sm" minInline="wide">
        <thead><tr>{['marketSector', 'marketOpportunities', 'marketWon', 'marketLost', 'marketWinRate', 'marketProjects', 'marketCollected', 'marketContribution', 'marketContractValue', 'marketRecurringProjects', 'marketMonthlyRecurring'].map(key =>
          <th key={key} scope="col">{t(`reports.${key}`)}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.sectorId}>
          <th scope="row">{locale === 'ar' ? row.nameAr : row.nameEn}</th>
          <td>{number.format(row.opportunities)}</td><td>{number.format(row.won)}</td><td>{number.format(row.lost)}</td>
          <td>{row.winRate === null ? '—' : percent.format(row.winRate)}</td>
          <td>{number.format(row.attributedProjects)} / {number.format(row.projects)}</td>
          <td>{row.attributedProjects ? number.format(row.collectedPiasters / 100) : '—'}</td>
          <td>{row.attributedProjects ? number.format(row.contributionPiasters / 100) : '—'}</td>
          <td>{row.contractedProjects ? number.format(row.contractValuePiasters / 100) : '—'}</td>
          <td>{row.contractedProjects ? `${number.format(row.recurringTermProjects)} / ${number.format(row.contractedProjects)}` : '—'}</td>
          <td>{row.recurringTermProjects ? number.format(row.monthlyRecurringPiasters / 100) : '—'}</td>
        </tr>)}</tbody>
      </Table>
    )}
  </SectionCard>;
}
