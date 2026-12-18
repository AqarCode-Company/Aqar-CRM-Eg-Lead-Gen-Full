import { useEffect, useMemo, useState } from 'react';
import { Radar } from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { formatAppError } from '../../lib/errors';
import { formatNumber } from '../../lib/formatting';
import { createRequestSequenceGuard } from '../../lib/requestSequence';
import { getCompetitorOverview } from '../../services/competitorService';
import type { CompetitorOverview } from '../../types/competitor';
import { Card, EmptyState, ErrorState, LoadingState } from '../../components/ui/Primitives';
import { PageHeader } from '../../components/ui/PageHeader';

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

  useEffect(() => {
    if (!user) return;
    const requestId = guard.begin();
    setLoading(true);
    setError(null);
    void getCompetitorOverview(user.uid)
      .then((next) => {
        if (guard.isCurrent(requestId)) setData(next);
      })
      .catch((err) => {
        if (guard.isCurrent(requestId)) setError(formatAppError(err, locale));
      })
      .finally(() => {
        if (guard.isCurrent(requestId)) setLoading(false);
      });
  }, [user, refreshTick, reload, locale, guard]);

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

  const typeRows: Array<[string, number]> = Object.entries(data.totals.byType).map(
    ([key, value]) => [typeLabel(key), value],
  );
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

  return (
    <div className="crm-page-stack">
      <PageHeader title={t('competitors.viewOverview')} />

      <div className="crm-grid-5">
        {tiles.map((tile) => (
          <Card key={tile.label} className="p-4">
            <p className="text-2xs font-medium text-[var(--muted-foreground)]">{tile.label}</p>
            <p className="mt-1 font-mono-tech text-2xl font-semibold tabular-nums">
              {formatNumber(tile.value)}
            </p>
          </Card>
        ))}
      </div>

      <div className="crm-grid-2">
        <Card className="crm-panel">
          <h3 className="text-sm font-semibold">{t('competitors.overviewByStatus')}</h3>
          <ul className="mt-3 space-y-2">
            {statusRows.map(([label, value]) => (
              <li key={label}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--muted-foreground)]">{label}</span>
                  <span className="font-mono-tech tabular-nums">{formatNumber(value)}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                  <div
                    className="crm-progress-fill h-full rounded-full bg-[var(--accent)]"
                    style={{ '--meter-value': `${Math.round((value / maxStatus) * 100)}%` } as React.CSSProperties}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="crm-panel">
          <h3 className="text-sm font-semibold">{t('competitors.overviewFreshness')}</h3>
          <dl className="mt-3 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <dt className="text-[var(--muted-foreground)]">{t('competitors.overviewNever')}</dt>
              <dd className="font-mono-tech tabular-nums">
                {formatNumber(data.freshness.neverVerified)}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[var(--muted-foreground)]">{t('competitors.overviewFresh30')}</dt>
              <dd className="font-mono-tech tabular-nums text-[var(--success-text)]">
                {formatNumber(data.freshness.verifiedLast30Days)}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[var(--muted-foreground)]">{t('competitors.overviewStale90')}</dt>
              <dd
                className={`font-mono-tech tabular-nums ${
                  data.freshness.staleOver90Days > 0 ? 'text-[var(--warning-text)] font-semibold' : ''
                }`}
              >
                {formatNumber(data.freshness.staleOver90Days)}
              </dd>
            </div>
          </dl>
        </Card>

        <Card className="crm-panel">
          <h3 className="text-sm font-semibold">{t('competitors.overviewByType')}</h3>
          <ul className="mt-3 space-y-2">
            {typeRows.length === 0 && (
              <li className="text-xs text-[var(--muted-foreground)]">{t('competitors.noDataYet')}</li>
            )}
            {typeRows.map(([label, value]) => (
              <li key={label}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--muted-foreground)]">{label}</span>
                  <span className="font-mono-tech tabular-nums">{formatNumber(value)}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                  <div
                    className="crm-progress-fill h-full rounded-full bg-[var(--accent)]"
                    style={{ '--meter-value': `${Math.round((value / maxType) * 100)}%` } as React.CSSProperties}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="crm-panel">
          <h3 className="text-sm font-semibold">{t('competitors.overviewFindings')}</h3>
          <dl className="mt-3 space-y-2 text-xs">
            {Object.keys(data.findings.byStatus).length === 0 ? (
              <p className="text-[var(--muted-foreground)]">{t('competitors.noDataYet')}</p>
            ) : (
              Object.entries(data.findings.byStatus).map(([key, value]) => (
                <div key={key} className="flex items-center justify-between">
                  <dt className="text-[var(--muted-foreground)]">{findingLabel(key)}</dt>
                  <dd className="font-mono-tech tabular-nums">{formatNumber(value)}</dd>
                </div>
              ))
            )}
          </dl>
        </Card>
      </div>

      <Card className="crm-panel">
        <h3 className="text-sm font-semibold">{t('competitors.overviewRecent')}</h3>
        {data.recentlyUpdated.length === 0 ? (
          <p className="mt-2 text-xs text-[var(--muted-foreground)]">{t('competitors.noDataYet')}</p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--border)]">
            {data.recentlyUpdated.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                <button
                  type="button"
                  onClick={() => onOpenCompetitor(row.id)}
                  className="truncate text-start font-medium hover:text-[var(--accent-text)]"
                >
                  {row.displayName}
                </button>
                <span className="shrink-0 font-mono-tech text-[var(--muted-foreground)]">
                  {row.updatedAt ? dateFmt.format(new Date(row.updatedAt)) : '—'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
