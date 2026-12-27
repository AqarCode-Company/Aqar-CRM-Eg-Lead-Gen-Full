'use client';
import { useEffect, useMemo, useState } from 'react';
import { Send } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { createRequestSequenceGuard, formatAppError } from '@aqar/shared-utils';
import { Table } from '@aqar/ui/controls';
import { formatDateTime, formatNumber } from '@aqar/ui/formatting';
import { Button, Card, EmptyState, ErrorState, LoadingState, Select, StatusText } from '@aqar/ui/primitives';
import {
  fetchOutgoingMonitor,
  MESSAGE_STATUSES,
  outgoingCopy,
  type MessageStatus,
  type OutgoingMonitor,
} from './outgoingMessages';

const PAGE = 50;
const MAX = 200;
const TONES: Record<MessageStatus, 'success' | 'warning' | 'error' | 'info' | 'neutral'> = {
  queued: 'warning',
  claimed: 'info',
  sent: 'success',
  failed: 'error',
  skipped: 'neutral',
};

/** What is waiting to go out, what failed and why, and which sending is on hold. */
export function OutgoingMessagesPanel({ timezone }: { timezone: string }) {
  const { t, locale } = useI18n();
  const copy = outgoingCopy(locale);
  const [query, setQuery] = useState<{ status: MessageStatus | ''; limit: number }>({ status: '', limit: PAGE });
  const [monitor, setMonitor] = useState<OutgoingMonitor | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const guard = useMemo(() => createRequestSequenceGuard(), []);

  useEffect(() => {
    const request = guard.begin();
    setError(null);
    fetchOutgoingMonitor(query.status, query.limit)
      .then((next) => {
        if (guard.isCurrent(request)) setMonitor(next);
      })
      .catch((err) => {
        if (guard.isCurrent(request)) setError(formatAppError(err, locale));
      });
  }, [query, reload, guard, locale]);

  if (error) return <ErrorState message={error} onRetry={() => setReload((count) => count + 1)} retryLabel={t('common.retry')} />;
  if (!monitor) return <LoadingState rows={6} />;

  const at = (date: string) => formatDateTime(new Date(date), locale, timezone);
  return (
    <div className="crm-page-stack">
      <Card className="crm-panel">
        <div className="crm-stack" data-space="loose">
          <dl className="crm-row" data-space="relaxed">
            {MESSAGE_STATUSES.map((status) => (
              <div key={status}>
                <dt className="text-xs text-[var(--muted-foreground)]">{copy.statuses[status]}</dt>
                <dd className="text-lg font-semibold tabular-nums">{formatNumber(monitor.counts[status])}</dd>
              </div>
            ))}
          </dl>
          {monitor.oldestQueuedAt && <p className="text-xs">{copy.oldest(at(monitor.oldestQueuedAt))}</p>}
          {monitor.stalled > 0 && (
            <StatusText tone="warning" wrap>
              {copy.stalled(formatNumber(monitor.stalled))}
            </StatusText>
          )}
          <p className="text-xs text-[var(--muted-foreground)]">{copy.suppressed(formatNumber(monitor.suppressedAddresses))}</p>
          <Select
            aria-label={copy.statusLabel}
            value={query.status}
            onChange={(event) => setQuery({ status: event.target.value as MessageStatus | '', limit: PAGE })}
          >
            <option value="">{copy.all}</option>
            {MESSAGE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {copy.statuses[status]}
              </option>
            ))}
          </Select>
        </div>
      </Card>
      {monitor.pausedDomains.length > 0 && (
        <Card className="crm-panel">
          <section className="crm-stack" aria-label={copy.pausedTitle}>
            <h2 className="crm-foundation-title">{copy.pausedTitle}</h2>
            <ul className="crm-stack">
              {monitor.pausedDomains.map((domain) => (
                <li className="crm-row" data-justify="between" key={domain.domain}>
                  <span className="text-sm" dir="ltr">{domain.domain}</span>
                  <StatusText tone="warning" wrap>
                    {[copy.pausedSince(at(domain.pausedAt)), domain.pauseReason === 'soft_bounces' ? copy.softBounces : domain.pauseReason]
                      .filter(Boolean)
                      .join(' · ')}
                  </StatusText>
                </li>
              ))}
            </ul>
          </section>
        </Card>
      )}
      {monitor.messages.length === 0 ? (
        <EmptyState
          icon={Send}
          headingLevel={2}
          title={query.status ? copy.noMatch : copy.empty}
          description={query.status ? undefined : copy.emptyBody}
        />
      ) : (
        <Card className="crm-table-frame overflow-hidden">
          <Table className="text-start text-xs" scroll="compact" minInline="narrow" containerClassName="rounded-none border-0 shadow-none">
            <thead>
              <tr>
                {[copy.created, copy.to, copy.message, copy.attempts, copy.status].map((label) => (
                  <th scope="col" className="px-[var(--space-3)] py-[var(--space-2)] text-start font-medium" key={label}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {monitor.messages.map((message) => (
                <tr key={message.id}>
                  <td className="px-[var(--space-3)] py-[var(--space-2)] whitespace-nowrap tabular-nums">{at(message.createdAt)}</td>
                  <td className="px-[var(--space-3)] py-[var(--space-2)]">
                    <span dir="ltr">{message.address}</span>
                    <p className="text-[var(--muted-foreground)]">{copy.channels[message.channel] ?? message.channel}</p>
                  </td>
                  <td className="px-[var(--space-3)] py-[var(--space-2)]">
                    <span dir="auto">{message.subject || copy.noSubject}</span>
                    {message.campaignName && (
                      <p className="text-[var(--muted-foreground)]" dir="auto">
                        {message.campaignName}
                      </p>
                    )}
                  </td>
                  <td className="px-[var(--space-3)] py-[var(--space-2)] tabular-nums">{formatNumber(message.attempts)}</td>
                  <td className="px-[var(--space-3)] py-[var(--space-2)]">
                    <StatusText tone={TONES[message.status]}>{copy.statuses[message.status]}</StatusText>
                    {message.lastError && (
                      <p className="break-words text-[var(--muted-foreground)]" dir="auto">
                        {message.lastError}
                      </p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
      {monitor.hasMore && query.limit < MAX && (
        <Button variant="secondary" onClick={() => setQuery((held) => ({ ...held, limit: Math.min(held.limit + PAGE, MAX) }))}>
          {copy.showMore}
        </Button>
      )}
    </div>
  );
}
