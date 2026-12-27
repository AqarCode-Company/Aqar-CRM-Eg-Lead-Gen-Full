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
import { useEffect, useMemo, useState } from 'react';
import { useScope } from '@aqar/ui/shell/scope';
import { TrendingUp } from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { formatNumber } from '@aqar/ui/formatting';
import { createRequestSequenceGuard } from '@aqar/shared-utils';
import { getCompetitorOverview, getMarketInsights } from './competitorService';
import type { CompetitorOverview, MarketInsights } from './types';
import { EmptyState, ErrorState, LoadingState } from '@aqar/ui/primitives';
import { PageHeader } from '@aqar/ui/page-header';

/**
 * What the records imply, stated as counts and not as claims.
 *
 * Every line here is arithmetic over rows already in the database: needs nobody covers, pains with a
 * stated cost, competitors nobody has checked, records with no evidence. Nothing is scored or ranked
 * by a model, and nothing here creates a finding.
 */
export function CompetitorInsightsView({ refreshTick }: { refreshTick: number }) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const [overview, setOverview] = useState<CompetitorOverview | null>(null);
  const [insights, setInsights] = useState<MarketInsights | null>(null);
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
    void Promise.all([
      getCompetitorOverview(user.uid, { market: scope.market, place: scope.place }),
      getMarketInsights(user.uid, { market: scope.market, place: scope.place }),
    ])
      .then(([nextOverview, nextInsights]) => {
        if (!guard.isCurrent(requestId)) return;
        setOverview(nextOverview);
        setInsights(nextInsights);
      })
      .catch((err) => {
        if (guard.isCurrent(requestId)) setError(formatAppError(err, locale));
      })
      .finally(() => {
        if (guard.isCurrent(requestId)) setLoading(false);
      });
  }, [user, refreshTick, reload, locale, guard, scope.market, scope.place]);

  if (loading) return <LoadingState rows={6} />;
  if (error) return <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} />;
  if (!overview || !insights) return null;

  const uncovered = insights.needs.filter((need) => need.gap);
  const costly = insights.pains.filter((pain) => pain.costImpact);
  const unverified = overview.freshness.neverVerified;
  const total = overview.totals.competitors;

  if (total === 0) {
    return (
      <EmptyState
        icon={TrendingUp}
        title={t('competitors.insightsEmptyTitle')}
        description={t('competitors.insightsEmptyBody')}
      />
    );
  }

  const cards: Array<{ label: string; value: number; note: string; tone?: 'warning' }> = [
    {
      label: t('competitors.insightsUncovered'),
      value: uncovered.length,
      note: t('competitors.insightsUncoveredNote'),
      tone: uncovered.length > 0 ? 'warning' : undefined,
    },
    {
      label: t('competitors.insightsCostly'),
      value: costly.length,
      note: t('competitors.insightsCostlyNote'),
    },
    {
      label: t('competitors.insightsUnverified'),
      value: unverified,
      note: t('competitors.insightsUnverifiedNote'),
      tone: unverified > 0 ? 'warning' : undefined,
    },
    {
      label: t('competitors.overviewEvidence'),
      value: overview.records.evidenceSources,
      note: t('competitors.insightsEvidenceNote'),
    },
  ];

  return (
    <div className="crm-page-stack">
      <PageHeader title={t('competitors.viewInsights')} />

      <SummaryGrid label={t('competitors.viewInsights')}>
        {cards.map((card) => (
          <SummaryCard
            key={card.label}
            label={card.label}
            value={formatNumber(card.value)}
            note={card.note}
            tone={card.tone}
          />
        ))}
      </SummaryGrid>

      <DataCard
        title={t('competitors.insightsGapsTitle')}
        description={t('competitors.insightsGapsBody')}
        count={uncovered.length}
        empty={
          uncovered.length === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)]">{t('competitors.noDataYet')}</p>
          ) : null
        }
      >
        <RecordList label={t('competitors.insightsGapsTitle')}>
          {uncovered.slice(0, 8).map((need) => (
            <RecordItem key={need.id} title={need.need} detail={need.gap} />
          ))}
        </RecordList>
      </DataCard>

      <SectionCard title={t('competitors.insightsFreshnessTitle')} description={t('competitors.insightsFreshnessBody')}>
        <SummaryLine
          label={t('competitors.overviewFresh30')}
          value={formatNumber(overview.freshness.verifiedLast30Days)}
        />
        <SummaryLine
          label={t('competitors.overviewStale90')}
          value={formatNumber(overview.freshness.staleOver90Days)}
        />
        <SummaryLine label={t('competitors.overviewNever')} value={formatNumber(unverified)} />
      </SectionCard>
    </div>
  );
}
