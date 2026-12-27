'use client';
import { DataCard, SummaryCard, SummaryGrid } from '@aqar/ui/workspace';
import { useEffect, useMemo, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { formatNumber } from '@aqar/ui/formatting';
import { normalizeArabicText } from '@aqar/shared-utils';
import { createRequestSequenceGuard } from '@aqar/shared-utils';
import { listCompetitors } from './competitorService';
import type { Competitor } from './types';
import { Table } from '@aqar/ui/controls';
import { EmptyState, ErrorState, LoadingState, StatusText } from '@aqar/ui/primitives';
import { PageHeader } from '@aqar/ui/page-header';

/**
 * Module settings, limited to what the data can actually answer.
 *
 * The review queue lists names that are close enough to be the same competitor spelled twice. It
 * never merges them: a merge is a decision about his market, so the queue only shows the pair and
 * says which rule flagged it.
 */
export function CompetitorSettingsView({ refreshTick }: { refreshTick: number }) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const guard = useMemo(() => createRequestSequenceGuard(), []);

  useEffect(() => {
    if (!user) return;
    const requestId = guard.begin();
    setLoading(true);
    setError(null);
    void listCompetitors(user.uid, {})
      .then((rows) => {
        if (guard.isCurrent(requestId)) setCompetitors(rows);
      })
      .catch((err) => {
        if (guard.isCurrent(requestId)) setError(formatAppError(err, locale));
      })
      .finally(() => {
        if (guard.isCurrent(requestId)) setLoading(false);
      });
  }, [user, refreshTick, reload, locale, guard]);

  const pairs = useMemo(() => {
    const found: Array<{ a: Competitor; b: Competitor; rule: 'same' | 'prefix' }> = [];
    const normalized = competitors.map((competitor) => ({
      competitor,
      key: normalizeArabicText(competitor.displayName),
    }));
    for (let i = 0; i < normalized.length; i += 1) {
      for (let j = i + 1; j < normalized.length; j += 1) {
        const left = normalized[i];
        const right = normalized[j];
        if (!left || !right || !left.key || !right.key) continue;
        if (left.key === right.key) {
          found.push({ a: left.competitor, b: right.competitor, rule: 'same' });
          continue;
        }
        const [short, long] = left.key.length <= right.key.length ? [left, right] : [right, left];
        if (short && long && short.key.length >= 6 && long.key.startsWith(short.key)) {
          found.push({ a: left.competitor, b: right.competitor, rule: 'prefix' });
        }
      }
    }
    return found;
  }, [competitors]);

  if (loading) return <LoadingState rows={5} />;
  if (error) return <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} />;

  return (
    <div className="crm-page-stack">
      <PageHeader title={t('competitors.settingsTitle')} subtitle={t('competitors.settingsSubtitle')} />

      <SummaryGrid label={t('competitors.settingsTitle')}>
        <SummaryCard label={t('competitors.overviewCompetitors')} value={formatNumber(competitors.length)} />
        <SummaryCard
          label={t('competitors.settingsReviewQueue')}
          value={formatNumber(pairs.length)}
          tone={pairs.length ? 'warning' : undefined}
        />
        <SummaryCard
          label={t('competitors.settingsImportGap')}
          value={t('competitors.settingsImportGapValue')}
          tone="warning"
        />
      </SummaryGrid>

      <DataCard
        title={t('competitors.settingsReviewQueue')}
        description={t('competitors.settingsReviewBody')}
        empty={
          pairs.length === 0 ? (
            <EmptyState
              icon={Settings2}
              title={t('competitors.settingsQueueEmpty')}
              description={t('competitors.settingsQueueEmptyBody')}
            />
          ) : null
        }
      >
        <Table className="text-xs">
          <thead>
            <tr className="text-[var(--muted-foreground)]">
              <th scope="col" className="px-3 py-2.5 text-start font-medium">
                {t('competitors.columnName')}
              </th>
              <th scope="col" className="px-3 py-2.5 text-start font-medium">
                {t('competitors.settingsLikelySame')}
              </th>
              <th scope="col" className="px-3 py-2.5 text-start font-medium">
                {t('competitors.settingsRule')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {pairs.map((pair) => (
              <tr key={`${pair.a.id}-${pair.b.id}`}>
                <td className="px-3 py-2.5 font-medium">{pair.a.displayName}</td>
                <td className="px-3 py-2.5">{pair.b.displayName}</td>
                <td className="px-3 py-2.5">
                  <StatusText tone={pair.rule === 'same' ? 'warning' : 'neutral'}>
                    {pair.rule === 'same' ? t('competitors.settingsRuleSame') : t('competitors.settingsRulePrefix')}
                  </StatusText>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </DataCard>
    </div>
  );
}
