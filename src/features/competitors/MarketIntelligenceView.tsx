import { useEffect, useMemo, useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { formatAppError } from '../../lib/errors';
import { formatNumber } from '../../lib/formatting';
import { createRequestSequenceGuard } from '../../lib/requestSequence';
import { detectFindings, newCandidatesOnly } from '../../lib/competitorFindings';
import {
  createFindings,
  getCapabilityCoverage,
  getMarketInsights,
  listCompetitors,
  reviewFinding,
} from '../../services/competitorService';
import type { CompetitorFinding, MarketInsights } from '../../types/competitor';
import type { ReferenceDataBundle } from '../../types/crm';
import { ConvertFindingDialog } from './ConvertFindingDialog';
import { Table } from '../../components/ui/Controls';
import { TabNav } from '../../components/ui/TabNav';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  StatusText,
} from '../../components/ui/Primitives';
import { PageHeader } from '../../components/ui/PageHeader';

/**
 * What the market says it needs and what it complains about, in its own words.
 *
 * Needs and pains are records with a quote and a source, not summaries I wrote. Coverage counts come
 * from the same rows, so a gap shown here is a gap the data holds.
 */
export function MarketIntelligenceView({
  refreshTick,
  refs,
}: {
  refreshTick: number;
  refs: ReferenceDataBundle | null;
}) {
  const { user } = useAuth();
  const { t } = useI18n();
  const [data, setData] = useState<MarketInsights | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'needs' | 'pains' | 'findings'>('needs');
  const [reload, setReload] = useState(0);
  const [detecting, setDetecting] = useState(false);
  const [convertTarget, setConvertTarget] = useState<CompetitorFinding | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const guard = useMemo(() => createRequestSequenceGuard(), []);

  useEffect(() => {
    if (!user) return;
    const requestId = guard.begin();
    setLoading(true);
    setError(null);
    void getMarketInsights(user.uid)
      .then((next) => {
        if (guard.isCurrent(requestId)) setData(next);
      })
      .catch((err) => {
        if (guard.isCurrent(requestId)) setError(formatAppError(err, 'ar'));
      })
      .finally(() => {
        if (guard.isCurrent(requestId)) setLoading(false);
      });
  }, [user, refreshTick, reload, guard]);

  const runDetection = async () => {
    if (!user) return;
    setDetecting(true);
    setNotice(null);
    try {
      const [coverage, competitors] = await Promise.all([
        getCapabilityCoverage(user.uid),
        listCompetitors(user.uid, {}),
      ]);
      const candidates = detectFindings({
        needs: data?.needs ?? [],
        pains: data?.pains ?? [],
        coverage,
        competitorNames: competitors.map((competitor) => competitor.displayName),
      });
      const fresh = newCandidatesOnly(candidates, data?.findings ?? []);
      const ids = await createFindings(user.uid, fresh, user.email ?? user.uid);
      setNotice(
        ids.length === 0
          ? t('competitors.detectNothingNew')
          : t('competitors.detectCreated').replace('{count}', String(ids.length)),
      );
      setReload((n) => n + 1);
    } catch (err) {
      setNotice(formatAppError(err, 'ar'));
    } finally {
      setDetecting(false);
    }
  };

  const setStatus = async (finding: CompetitorFinding, status: CompetitorFinding['status']) => {
    if (!user) return;
    await reviewFinding(user.uid, finding.id, status, user.email ?? user.uid);
    setReload((n) => n + 1);
  };

  if (loading) return <LoadingState rows={7} />;
  if (error) return <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} />;
  if (!data) return null;

  const findingLabel = (status: string): string =>
    status === 'approved'
      ? t('competitors.findApproved')
      : status === 'rejected'
        ? t('competitors.findRejected')
        : status === 'converted'
          ? t('competitors.findConverted')
          : status === 'reviewing'
            ? t('competitors.findReviewing')
            : t('competitors.findNew');

  const confidenceLabel = (confidence: string): string =>
    confidence === 'high'
      ? t('competitors.severityHigh')
      : confidence === 'low'
        ? t('competitors.severityLow')
        : t('competitors.severityMedium');

  const severityTone = (severity: string) =>
    severity === 'high' ? 'error' : severity === 'medium' ? 'warning' : 'neutral';

  return (
    <div className="crm-page-stack">
      <PageHeader title={t('competitors.viewIntel')} />

      <div className="crm-grid-4">
        <Card className="crm-panel">
          <p className="text-2xs font-medium text-[var(--muted-foreground)]">
            {t('competitors.intelOpenNeeds')}
          </p>
          <p className="mt-1 font-mono-tech text-2xl font-semibold tabular-nums">
            {formatNumber(data.coverage.openNeeds)}
          </p>
        </Card>
        <Card className="crm-panel">
          <p className="text-2xs font-medium text-[var(--muted-foreground)]">
            {t('competitors.intelPains')}
          </p>
          <p className="mt-1 font-mono-tech text-2xl font-semibold tabular-nums">
            {formatNumber(data.coverage.pains)}
          </p>
        </Card>
        <Card className="crm-panel">
          <p className="text-2xs font-medium text-[var(--muted-foreground)]">
            {t('competitors.intelOpenFindings')}
          </p>
          <p className="mt-1 font-mono-tech text-2xl font-semibold tabular-nums">
            {formatNumber(data.coverage.openFindings)}
          </p>
        </Card>
        <Card className="crm-panel">
          <p className="text-2xs font-medium text-[var(--muted-foreground)]">
            {t('competitors.intelConverted')}
          </p>
          <p className="mt-1 font-mono-tech text-2xl font-semibold tabular-nums">
            {formatNumber(data.coverage.convertedFindings)}
          </p>
        </Card>
      </div>

      <TabNav
        ariaLabel={t('competitors.intelTabs')}
        activeTab={tab}
        onChange={(id) => setTab(id as 'needs' | 'pains' | 'findings')}
        tabs={[
          { id: 'needs', label: t('competitors.intelNeeds'), badge: data.needs.length },
          { id: 'pains', label: t('competitors.intelPains'), badge: data.pains.length },
          { id: 'findings', label: t('competitors.tabFindings'), badge: data.findings.length },
        ]}
      />

      {tab === 'needs' &&
        (data.needs.length === 0 ? (
          <EmptyState
            icon={Lightbulb}
            title={t('competitors.intelNoNeeds')}
            description={t('competitors.intelNoNeedsBody')}
          />
        ) : (
          <Card className="p-0">
            <Table className="text-xs">
              <thead>
                <tr className="text-[var(--muted-foreground)]">
                  <th scope="col" className="px-3 py-2.5 text-start font-medium">
                    {t('competitors.intelNeed')}
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-start font-medium">
                    {t('competitors.intelRequestedBy')}
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-start font-medium">
                    {t('competitors.intelQuote')}
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-start font-medium">
                    {t('competitors.intelCoveredBy')}
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-start font-medium">
                    {t('competitors.intelGap')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {data.needs.map((need) => (
                  <tr key={need.id}>
                    <td className="px-3 py-2.5 font-medium">{need.need}</td>
                    <td className="px-3 py-2.5 text-[var(--muted-foreground)]">
                      {need.requestedBy ?? '—'}
                    </td>
                    <td className="px-3 py-2.5 text-[var(--muted-foreground)]">
                      {need.evidenceQuote ?? '—'}
                    </td>
                    <td className="px-3 py-2.5 text-[var(--muted-foreground)]">
                      {need.coveredBy ?? '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      {/* The gap is a sentence, not a status: it stays in text colour and the
                          severity, which is a state, carries the one mark. */}
                      {need.gap ? (
                        <div className="flex items-start gap-2">
                          <StatusText tone={severityTone(need.severity)}>
                            {need.severity === 'high'
                              ? t('competitors.severityHigh')
                              : need.severity === 'low'
                                ? t('competitors.severityLow')
                                : t('competitors.severityMedium')}
                          </StatusText>
                          <span className="text-[var(--foreground)]">{need.gap}</span>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        ))}

      {tab === 'pains' &&
        (data.pains.length === 0 ? (
          <EmptyState
            icon={Lightbulb}
            title={t('competitors.intelNoPains')}
            description={t('competitors.intelNoPainsBody')}
          />
        ) : (
          <div className="space-y-2">
            {data.pains.map((pain) => (
              <Card key={pain.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold">{pain.pain}</h3>
                  <span className="text-2xs text-[var(--muted-foreground)]">
                    {pain.sourceType ?? '—'} · {formatNumber(pain.occurrences)}{' '}
                    {t('competitors.intelOccurrences')}
                  </span>
                </div>
                {pain.quote && (
                  <blockquote className="mt-1.5 border-s-2 border-[var(--border)] ps-2 text-xs text-[var(--muted-foreground)]">
                    {pain.quote}
                  </blockquote>
                )}
                <dl className="mt-2 text-xs crm-grid-2">
                  <div>
                    <dt className="text-[var(--muted-foreground)]">{t('competitors.intelCost')}</dt>
                    <dd>{pain.costImpact ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--muted-foreground)]">{t('competitors.intelOurAnswer')}</dt>
                    <dd>{pain.ourAnswer ?? '—'}</dd>
                  </div>
                </dl>
              </Card>
            ))}
          </div>
        ))}

      {tab === 'findings' && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button loading={detecting} onClick={runDetection}>
              {t('competitors.detectAction')}
            </Button>
            <span className="text-xs text-[var(--muted-foreground)]">{t('competitors.detectHint')}</span>
          </div>
          {notice && <span className="text-xs text-[var(--accent-text)]">{notice}</span>}
        </div>
      )}

      {tab === 'findings' &&
        (data.findings.length === 0 ? (
          <EmptyState
            icon={Lightbulb}
            title={t('competitors.intelNoFindings')}
            description={t('competitors.intelNoFindingsBody')}
          />
        ) : (
          <div className="space-y-2">
            {data.findings.map((finding) => (
              <Card key={finding.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">{finding.title}</h3>
                  <div className="flex items-center gap-2">
                    <StatusText
                      tone={
                        finding.status === 'approved' || finding.status === 'converted'
                          ? 'success'
                          : finding.status === 'rejected'
                            ? 'error'
                            : 'info'
                      }
                    >
                      {findingLabel(finding.status)}
                    </StatusText>
                    <span className="text-2xs text-[var(--muted-foreground)]">
                      {t('competitors.confidence')}: {confidenceLabel(finding.confidence)}
                    </span>
                  </div>
                </div>
                {finding.detail && (
                  <p className="mt-1 whitespace-pre-line text-xs text-[var(--muted-foreground)]">
                    {finding.detail}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {finding.status === 'new' && (
                    <Button size="sm" variant="secondary" onClick={() => void setStatus(finding, 'reviewing')}>
                      {t('competitors.findingStartReview')}
                    </Button>
                  )}
                  {(finding.status === 'new' || finding.status === 'reviewing') && (
                    <>
                      <Button size="sm" onClick={() => void setStatus(finding, 'approved')}>
                        {t('competitors.findingApprove')}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => void setStatus(finding, 'rejected')}>
                        {t('competitors.findingReject')}
                      </Button>
                    </>
                  )}
                  {finding.status === 'approved' && (
                    <Button size="sm" onClick={() => setConvertTarget(finding)}>
                      {t('competitors.findingConvert')}
                    </Button>
                  )}
                  {finding.status === 'converted' && finding.convertedOpportunityId && (
                    <span className="text-2xs text-[var(--muted-foreground)]">
                      {t('competitors.findingConvertedTo')}: {finding.convertedOpportunityId}
                    </span>
                  )}
                </div>
              </Card>
            ))}
          </div>
        ))}

      <ConvertFindingDialog
        finding={convertTarget}
        refs={refs}
        open={Boolean(convertTarget)}
        onClose={() => setConvertTarget(null)}
        onConverted={() => setReload((n) => n + 1)}
      />
    </div>
  );
}
