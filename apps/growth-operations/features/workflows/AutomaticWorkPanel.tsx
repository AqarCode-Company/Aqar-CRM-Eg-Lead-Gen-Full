'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { formatDateTime, formatNumber } from '@aqar/ui/formatting';
import { Card, ErrorState, LoadingState, StatusText } from '@aqar/ui/primitives';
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

  if (error) return <ErrorState message={error} onRetry={() => setReload((count) => count + 1)} retryLabel={t('common.retry')} />;
  if (!monitor) return <LoadingState rows={5} />;

  const at = (date: string) => formatDateTime(new Date(date), locale, timezone);
  return (
    <div className="crm-page-stack">
      {AUTOMATIC_KINDS.map((kind) => {
        const summary = monitor[kind];
        const words = copy.kinds[kind];
        return (
          <Card className="crm-panel" key={kind}>
            <section className="crm-stack" data-space="loose" aria-label={words.title}>
              <div className="crm-row" data-justify="between">
                <h2 className="crm-foundation-title">{words.title}</h2>
                <Link className="text-xs text-[var(--accent-text)] underline" href={words.href} aria-label={`${copy.open}: ${words.title}`}>
                  {copy.open}
                </Link>
              </div>
              <dl className="crm-row" data-space="relaxed">
                {([[words.total, summary.total], [copy.late, summary.late], [copy.failed, summary.failed]] as const).map(
                  ([label, count]) => (
                    <div key={label}>
                      <dt className="text-xs text-[var(--muted-foreground)]">{label}</dt>
                      <dd className="text-lg font-semibold tabular-nums">{formatNumber(count)}</dd>
                    </div>
                  ),
                )}
              </dl>
              <p className="text-xs text-[var(--muted-foreground)]">
                {[
                  summary.lastSuccessAt ? copy.lastSuccess(at(summary.lastSuccessAt)) : copy.never,
                  summary.nextAt ? copy.next(at(summary.nextAt)) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </section>
          </Card>
        );
      })}
      <Card className="crm-panel">
        <section className="crm-stack" data-space="loose" aria-label={copy.problems}>
          <h2 className="crm-foundation-title">{copy.problems}</h2>
          {monitor.problems.length === 0 ? (
            <p className="crm-foundation-text">{copy.noProblems}</p>
          ) : (
            <ul className="crm-stack" data-space="loose">
              {monitor.problems.map((problem) => (
                <li className="crm-stack" data-space="tight" key={`${problem.kind}-${problem.id}`}>
                  <div className="crm-row" data-justify="between">
                    <p className="break-words text-sm font-medium" dir="auto">
                      {problem.name || copy.kinds[problem.kind].title}
                    </p>
                    <StatusText tone="error">{copy.failed}</StatusText>
                  </div>
                  <p className="break-words text-xs" dir="auto">{problem.error || copy.noReason}</p>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    {[at(problem.at), problem.retryAt ? copy.retry(at(problem.retryAt)) : null].filter(Boolean).join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {monitor.hasMore && <p className="text-xs text-[var(--muted-foreground)]">{copy.more}</p>}
        </section>
      </Card>
    </div>
  );
}
