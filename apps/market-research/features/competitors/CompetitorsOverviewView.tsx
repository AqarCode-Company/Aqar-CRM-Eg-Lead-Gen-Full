'use client';
import {
  DataCard,
  RecordItem,
  RecordList,
  SectionCard,
  SummaryCard,
  SummaryGrid,
  SummaryLine,
} from '@aqar/ui/workspace';
import { Meter } from '@aqar/ui/layout';
import { useEffect, useMemo, useState } from 'react';
import { useScope } from '@aqar/ui/shell/scope';
import { Radar } from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { formatAppError, createRequestSequenceGuard } from '@aqar/shared-utils';
import { formatNumber } from '@aqar/ui/formatting';
import { getCompetitorOverview } from './competitorService';
import type { CompetitorOverview } from './types';
import { EmptyState, ErrorState, LoadingState } from '@aqar/ui/primitives';
import { PageHeader } from '@aqar/ui/page-header';

/**
 * The module's landing numbers. Every figure is a count the server returned; a zero stays a
 * zero and an empty module says it is empty instead of drawing an empty chart.
 */
export function CompetitorsOverviewView({
  onOpenCompetitor,
  refreshTick,
}: {
  onOpenCompetitor: (competitorId: string) => void;
  refreshTick: number;
}) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const [data, setData] = useState<CompetitorOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const guard = useMemo(() => createRequestSequenceGuard(), []);

  const scope = useScope();
  useEffect(() => {
    if (!user) return;
    const requestId = guard.begin();
    setLoading(true);
    setError(null);
    void getCompetitorOverview(user.uid, { market: scope.market, place: scope.place })
      .then((next) => {
        if (guard.isCurrent(requestId)) setData(next);
      })
      .catch((err) => {
        if (guard.isCurrent(requestId)) setError(formatAppError(err, locale));
      })
      .finally(() => {
        if (guard.isCurrent(requestId)) setLoading(false);
      });
  }, [user, refreshTick, reload, locale, guard, scope.market, scope.place]);

  const dateFmt = useMemo(
    () => new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB-u-nu-latn', { dateStyle: 'medium' }),
    [locale],
  );

  if (loading) return <LoadingState rows={6} />;
  if (error) return <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} />;
  if (!data) return null;

  if (data.totals.competitors === 0) {
    return (
      <EmptyState
        icon={Radar}
        title={t('competitors.overviewEmptyTitle')}
        description={t('competitors.overviewEmptyBody')}
      />
    );
  }

  const statusRows: Array<[string, number]> = [
    [t('competitors.statusActive'), data.totals.byStatus.active ?? 0],
    [t('competitors.statusWatch'), data.totals.byStatus.watch ?? 0],
    [t('competitors.statusArchived'), data.totals.byStatus.archived ?? 0],
  ];
  const typeLabel = (value: string): string => {
    switch (value) {
      case 'agency':
        return t('competitors.typeAgency');
      case 'saas_local':
        return t('competitors.typeSaasLocal');
      case 'saas_foreign':
        return t('competitors.typeSaasForeign');
      case 'freelancer':
        return t('competitors.typeFreelancer');
      case 'reseller':
        return t('competitors.typeReseller');
      default:
        return t('competitors.typeOther');
    }
  };

  const findingLabel = (value: string): string => {
    switch (value) {
      case 'reviewing':
        return t('competitors.findReviewing');
      case 'approved':
        return t('competitors.findApproved');
      case 'rejected':
        return t('competitors.findRejected');
      case 'converted':
        return t('competitors.findConverted');
      default:
        return t('competitors.findNew');
    }
  };

  const typeRows: Array<[string, number]> = Object.entries(data.totals.byType).map(([key, value]) => [
    typeLabel(key),
    value,
  ]);
  const maxStatus = Math.max(1, ...statusRows.map(([, value]) => value));
  const maxType = Math.max(1, ...typeRows.map(([, value]) => value));

  const tiles: Array<{ label: string; value: number; note?: string }> = [
    {
      label: t('competitors.overviewCompetitors'),
      value: data.totals.competitors,
    },
    {
      label: t('competitors.overviewServices'),
      value: data.records.services,
    },
    {
      label: t('competitors.overviewPricing'),
      value: data.records.pricingObservations,
    },
    {
      label: t('competitors.overviewEvidence'),
      value: data.records.evidenceSources,
    },
    {
      label: t('competitors.overviewLinks'),
      value: data.records.companyLinks,
    },
  ];

  const nothingYet = <p className="text-xs text-[var(--muted-foreground)]">{t('competitors.noDataYet')}</p>;

  return (
    <div className="crm-page-stack">
      <PageHeader title={t('competitors.viewOverview')} />

      <SummaryGrid label={t('competitors.viewOverview')}>
        {tiles.map((tile) => (
          <SummaryCard key={tile.label} label={tile.label} value={formatNumber(tile.value)} />
        ))}
      </SummaryGrid>

      <div className="crm-grid-2">
        <SectionCard title={t('competitors.overviewByStatus')}>
          <Breakdown rows={statusRows} most={maxStatus} />
        </SectionCard>
        <SectionCard title={t('competitors.overviewByType')}>
          {typeRows.length > 0 ? <Breakdown rows={typeRows} most={maxType} /> : nothingYet}
        </SectionCard>
        <SectionCard title={t('competitors.overviewFreshness')}>
          <SummaryLine label={t('competitors.overviewNever')} value={formatNumber(data.freshness.neverVerified)} />
          <SummaryLine
            label={t('competitors.overviewFresh30')}
            value={formatNumber(data.freshness.verifiedLast30Days)}
          />
          <SummaryLine label={t('competitors.overviewStale90')} value={formatNumber(data.freshness.staleOver90Days)} />
        </SectionCard>
        <SectionCard title={t('competitors.overviewFindings')}>
          {Object.keys(data.findings.byStatus).length === 0
            ? nothingYet
            : Object.entries(data.findings.byStatus).map(([key, value]) => (
                <SummaryLine key={key} label={findingLabel(key)} value={formatNumber(value)} />
              ))}
        </SectionCard>
      </div>

      <DataCard title={t('competitors.overviewRecent')} empty={data.recentlyUpdated.length === 0 ? nothingYet : null}>
        <RecordList label={t('competitors.overviewRecent')}>
          {data.recentlyUpdated.map((row) => (
            <RecordItem
              key={row.id}
              title={
                <button type="button" onClick={() => onOpenCompetitor(row.id)} className="cursor-pointer text-start">
                  <bdi>{row.displayName}</bdi>
                </button>
              }
              status={
                <bdi className="text-xs tabular-nums text-[var(--muted-foreground)]">
                  {row.updatedAt ? dateFmt.format(new Date(row.updatedAt)) : '—'}
                </bdi>
              }
            />
          ))}
        </RecordList>
      </DataCard>
    </div>
  );
}

/** How a total splits: each part as a line with its share of the largest one drawn under it. */
function Breakdown({ rows, most }: { rows: Array<[string, number]>; most: number }) {
  return (
    <>
      {rows.map(([label, value]) => (
        <div key={label} className="crm-stack" data-space="tight">
          <SummaryLine label={label} value={formatNumber(value)} />
          <Meter value={Math.round((value / most) * 100)} />
        </div>
      ))}
    </>
  );
}
