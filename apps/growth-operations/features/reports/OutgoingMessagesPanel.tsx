'use client';
import { Alert } from '@aqar/ui/layout';
import {
  DataCard,
  FilterCard,
  LoadMoreCard,
  RecordItem,
  RecordList,
  SummaryCard,
  SummaryGrid,
} from '@aqar/ui/workspace';
import { useEffect, useMemo, useState } from 'react';
import { Send } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { createRequestSequenceGuard, formatAppError } from '@aqar/shared-utils';
import { Table } from '@aqar/ui/controls';
import { formatDateTime, formatNumber } from '@aqar/ui/formatting';
import { EmptyState, ErrorState, LoadingState, Select, StatusText } from '@aqar/ui/primitives';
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

  if (error)
    return (
      <ErrorState message={error} onRetry={() => setReload((count) => count + 1)} retryLabel={t('common.retry')} />
    );
  if (!monitor) return <LoadingState rows={6} />;

  const at = (date: string) => formatDateTime(new Date(date), locale, timezone);
  return (
    <div className="crm-page-stack">
      <SummaryGrid label={copy.statusLabel}>
        {MESSAGE_STATUSES.map((status) => (
          <SummaryCard key={status} label={copy.statuses[status]} value={formatNumber(monitor.counts[status])} />
        ))}
      </SummaryGrid>
      {monitor.stalled > 0 && <Alert tone="warning">{copy.stalled(formatNumber(monitor.stalled))}</Alert>}
      {monitor.pausedDomains.length > 0 && (
        <DataCard title={copy.pausedTitle} count={monitor.pausedDomains.length}>
          <RecordList label={copy.pausedTitle}>
            {monitor.pausedDomains.map((domain) => (
              <RecordItem
                key={domain.domain}
                title={<bdi>{domain.domain}</bdi>}
                status={
                  <StatusText tone="warning" wrap>
                    {[
                      copy.pausedSince(at(domain.pausedAt)),
                      domain.pauseReason === 'soft_bounces' ? copy.softBounces : domain.pauseReason,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </StatusText>
                }
              />
            ))}
          </RecordList>
        </DataCard>
      )}
      <FilterCard
        active={
          <p className="text-xs text-[var(--muted-foreground)]">
            {[
              monitor.oldestQueuedAt ? copy.oldest(at(monitor.oldestQueuedAt)) : null,
              copy.suppressed(formatNumber(monitor.suppressedAddresses)),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        }
      >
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
      </FilterCard>
      {monitor.messages.length === 0 ? (
        <EmptyState
          icon={Send}
          headingLevel={2}
          title={query.status ? copy.noMatch : copy.empty}
          description={query.status ? undefined : copy.emptyBody}
        />
      ) : (
        <DataCard>
          <Table
            className="text-start text-xs"
            scroll="compact"
            minInline="narrow"
            containerClassName="rounded-none border-0 shadow-none"
          >
            <thead>
              <tr>
                {[copy.created, copy.to, copy.message, copy.attempts, copy.status].map((label) => (
                  <th
                    scope="col"
                    className="px-[var(--space-3)] py-[var(--space-2)] text-start font-medium"
                    key={label}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {monitor.messages.map((message) => (
                <tr key={message.id}>
                  <td className="px-[var(--space-3)] py-[var(--space-2)] whitespace-nowrap tabular-nums">
                    {at(message.createdAt)}
                  </td>
                  <td className="px-[var(--space-3)] py-[var(--space-2)]">
                    <span dir="ltr">{message.address}</span>
                    <p className="text-[var(--muted-foreground)]">
                      {copy.channels[message.channel] ?? message.channel}
                    </p>
                  </td>
                  <td className="px-[var(--space-3)] py-[var(--space-2)]">
                    <span dir="auto">{message.subject || copy.noSubject}</span>
                    {message.campaignName && (
                      <p className="text-[var(--muted-foreground)]" dir="auto">
                        {message.campaignName}
                      </p>
                    )}
                  </td>
                  <td className="px-[var(--space-3)] py-[var(--space-2)] tabular-nums">
                    {formatNumber(message.attempts)}
                  </td>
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
        </DataCard>
      )}
      {monitor.hasMore && query.limit < MAX && (
        <LoadMoreCard
          shown={monitor.messages.length}
          hasMore
          label={copy.showMore}
          onMore={() => setQuery((held) => ({ ...held, limit: Math.min(held.limit + PAGE, MAX) }))}
        />
      )}
    </div>
  );
}
