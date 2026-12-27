'use client';
import { CircleCheck } from 'lucide-react';
import { EmptyState } from '@aqar/ui/primitives';
import { DataCard, FactsGrid, RecordItem, RecordList, SectionCard } from '@aqar/ui/workspace';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { formatDateTime, formatNumber } from '@aqar/ui/formatting';
import { ErrorState, LoadingState, StatusText } from '@aqar/ui/primitives';
import { AUTOMATIC_KINDS, automaticCopy, fetchAutomationMonitor, type AutomationMonitor } from './automaticWork';

/** The work that runs on its own: whether each kind is keeping up, and what failed and why. */
export function AutomaticWorkPanel({ timezone }: { timezone: string }) {
  const { t, locale } = useI18n();
  const copy = automaticCopy(locale);
  const [monitor, setMonitor] = useState<AutomationMonitor | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let current = true;
    setError(null);
    fetchAutomationMonitor()
      .then((next) => {
        if (current) setMonitor(next);
      })
      .catch((err) => {
        if (current) setError(formatAppError(err, locale));
      });
    return () => {
      current = false;
    };
  }, [reload, locale]);

  if (error)
    return (
      <ErrorState message={error} onRetry={() => setReload((count) => count + 1)} retryLabel={t('common.retry')} />
    );
  if (!monitor) return <LoadingState rows={5} />;

  const at = (date: string) => formatDateTime(new Date(date), locale, timezone);
  return (
    <div className="crm-page-stack">
      <div className="crm-grid-3">
        {AUTOMATIC_KINDS.map((kind) => {
          const summary = monitor[kind];
          const words = copy.kinds[kind];
          return (
            <SectionCard
              key={kind}
              title={words.title}
              actions={
                <Link
                  className="text-xs text-[var(--accent-text)] underline"
                  href={words.href}
                  aria-label={`${copy.open}: ${words.title}`}
                >
                  {copy.open}
                </Link>
              }
            >
              <FactsGrid
                items={[
                  { label: words.total, value: formatNumber(summary.total) },
                  { label: copy.late, value: formatNumber(summary.late) },
                  { label: copy.failed, value: formatNumber(summary.failed) },
                ]}
              />
              <p className="text-xs text-[var(--muted-foreground)]">
                {[
                  summary.lastSuccessAt ? copy.lastSuccess(at(summary.lastSuccessAt)) : copy.never,
                  summary.nextAt ? copy.next(at(summary.nextAt)) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </SectionCard>
          );
        })}
      </div>
      <DataCard
        title={copy.problems}
        description={monitor.hasMore ? copy.more : undefined}
        count={monitor.problems.length}
        empty={monitor.problems.length === 0 ? <EmptyState icon={CircleCheck} title={copy.noProblems} /> : null}
      >
        <RecordList label={copy.problems}>
          {monitor.problems.map((problem) => (
            <RecordItem
              key={`${problem.kind}-${problem.id}`}
              title={<bdi>{problem.name || copy.kinds[problem.kind].title}</bdi>}
              detail={
                <>
                  <p dir="auto">{problem.error || copy.noReason}</p>
                  <p>
                    {[at(problem.at), problem.retryAt ? copy.retry(at(problem.retryAt)) : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </>
              }
              status={<StatusText tone="error">{copy.failed}</StatusText>}
            />
          ))}
        </RecordList>
      </DataCard>
    </div>
  );
}
