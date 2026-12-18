import { useEffect, useMemo, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { formatAppError } from '../../lib/errors';
import { formatNumber } from '../../lib/formatting';
import { createRequestSequenceGuard } from '../../lib/requestSequence';
import { getCompetitorOverview, getMarketInsights } from '../../services/competitorService';
import type { CompetitorOverview, MarketInsights } from '../../types/competitor';
import { Card, EmptyState, ErrorState, LoadingState } from '../../components/ui/Primitives';
import { PageHeader } from '../../components/ui/PageHeader';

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

  useEffect(() => {
    if (!user) return;
    const requestId = guard.begin();
    setLoading(true);
    setError(null);
    void Promise.all([getCompetitorOverview(user.uid), getMarketInsights(user.uid)])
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
  }, [user, refreshTick, reload, locale, guard]);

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

      <div className="crm-grid-4">
        {cards.map((card) => (
          <Card key={card.label} className="p-4">
            <p className="text-2xs font-medium text-[var(--muted-foreground)]">{card.label}</p>
            <p
              className={`mt-1 font-mono-tech text-2xl font-semibold tabular-nums ${
                card.tone === 'warning' ? 'text-[var(--warning-text)]' : ''
              }`}
            >
              {formatNumber(card.value)}
            </p>
            <p className="mt-1 text-2xs text-[var(--muted-foreground)]">{card.note}</p>
          </Card>
        ))}
      </div>

      <Card className="crm-panel">
        <h3 className="text-sm font-semibold">{t('competitors.insightsGapsTitle')}</h3>
        <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
          {t('competitors.insightsGapsBody')}
        </p>
        {uncovered.length === 0 ? (
          <p className="mt-3 text-xs text-[var(--muted-foreground)]">{t('competitors.noDataYet')}</p>
        ) : (
          <ul className="crm-stack mt-3">
            {uncovered.slice(0, 8).map((need) => (
              <li key={need.id} className="rounded-lg border border-[var(--border)] px-3 py-2 text-xs">
                <p className="font-medium">{need.need}</p>
                <p className="mt-0.5 text-[var(--muted-foreground)]">{need.gap}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="crm-panel">
        <h3 className="text-sm font-semibold">{t('competitors.insightsFreshnessTitle')}</h3>
        <ul className="mt-2 space-y-1 text-xs">
          <li className="flex items-center justify-between">
            <span className="text-[var(--muted-foreground)]">{t('competitors.overviewFresh30')}</span>
            <span className="font-mono-tech tabular-nums">
              {formatNumber(overview.freshness.verifiedLast30Days)}
            </span>
          </li>
          <li className="flex items-center justify-between">
            <span className="text-[var(--muted-foreground)]">{t('competitors.overviewStale90')}</span>
            <span className="font-mono-tech tabular-nums">
              {formatNumber(overview.freshness.staleOver90Days)}
            </span>
          </li>
          <li className="flex items-center justify-between">
            <span className="text-[var(--muted-foreground)]">{t('competitors.overviewNever')}</span>
            <span className="font-mono-tech tabular-nums">{formatNumber(unverified)}</span>
          </li>
        </ul>
        <p className="mt-2 text-2xs text-[var(--muted-foreground)]">
          {t('competitors.insightsFreshnessBody')}
        </p>
      </Card>
    </div>
  );
}
