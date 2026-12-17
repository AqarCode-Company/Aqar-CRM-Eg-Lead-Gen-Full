import { useEffect, useMemo, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { formatAppError } from '../../lib/errors';
import { formatNumber } from '../../lib/formatting';
import { normalizeArabicText } from '../../lib/normalization';
import { createRequestSequenceGuard } from '../../lib/requestSequence';
import { listCompetitors } from '../../services/competitorService';
import type { Competitor } from '../../types/competitor';
import { Table } from '../../components/ui/Controls';
import { Card, EmptyState, ErrorState, LoadingState, StatusText } from '../../components/ui/Primitives';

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
        if (!left.key || !right.key) continue;
        if (left.key === right.key) {
          found.push({ a: left.competitor, b: right.competitor, rule: 'same' });
          continue;
        }
        const [short, long] = left.key.length <= right.key.length ? [left, right] : [right, left];
        if (short.key.length >= 6 && long.key.startsWith(short.key)) {
          found.push({ a: left.competitor, b: right.competitor, rule: 'prefix' });
        }
      }
    }
    return found;
  }, [competitors]);

  if (loading) return <LoadingState rows={5} />;
  if (error) return <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} />;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <Card className="p-4">
        <div className="flex items-center gap-2">
          <Settings2 className="h-4 w-4 text-[var(--accent)]" />
          <h2 className="text-lg font-semibold tracking-tight">{t('competitors.settingsTitle')}</h2>
        </div>
        <p className="mt-1 text-sm text-[var(--muted-foreground)]">
          {t('competitors.settingsSubtitle')}
        </p>
        <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-[var(--muted-foreground)]">{t('competitors.overviewCompetitors')}</dt>
            <dd className="font-mono-tech text-base">{formatNumber(competitors.length)}</dd>
          </div>
          <div>
            <dt className="text-[var(--muted-foreground)]">{t('competitors.settingsReviewQueue')}</dt>
            <dd className="font-mono-tech text-base">{formatNumber(pairs.length)}</dd>
          </div>
          <div>
            <dt className="text-[var(--muted-foreground)]">{t('competitors.settingsImportGap')}</dt>
            <dd className="text-[var(--warning)]">{t('competitors.settingsImportGapValue')}</dd>
          </div>
        </dl>
      </Card>

      <Card className="p-0">
        <div className="border-b border-[var(--border)] px-3 py-2">
          <h3 className="text-sm font-semibold">{t('competitors.settingsReviewQueue')}</h3>
          <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
            {t('competitors.settingsReviewBody')}
          </p>
        </div>
        {pairs.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={Settings2}
              title={t('competitors.settingsQueueEmpty')}
              description={t('competitors.settingsQueueEmptyBody')}
            />
          </div>
        ) : (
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
                      {pair.rule === 'same'
                        ? t('competitors.settingsRuleSame')
                        : t('competitors.settingsRulePrefix')}
                    </StatusText>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
