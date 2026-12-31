'use client';
import { DataPagination } from '@aqar/ui/data-workspace';
import { DataCard, SectionCard, usePagedList } from '@aqar/ui/workspace';
import { useEffect, useState } from 'react';
import { FileCode2, Shield } from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { Table } from '@aqar/ui/controls';
import { formatAppError } from '@aqar/shared-utils';
import { createAbortableRequestController, createRequestSequenceGuard } from '@aqar/shared-utils';
import { formatDateTime } from '@aqar/ui/formatting';
import { listAuditLogs } from '../crm/crmService';
import { openApiDocumentUrl } from './apiDocUrl';
import { OutgoingMessagesPanel } from './OutgoingMessagesPanel';
import { MarketPerformancePanel } from './MarketPerformancePanel';
import type { AuditLog } from '../crm/types';
import { EmptyState, ErrorState, LoadingState, SegmentedControl } from '@aqar/ui/primitives';
import { PageHeader } from '@aqar/ui/page-header';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';

export function ReportsView({ timezone }: { timezone: string }) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<'audit' | 'messages' | 'openapi' | 'market'>('audit');
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [requestGuard] = useState(createRequestSequenceGuard);
  const [requestAbort] = useState(createAbortableRequestController);
  // The document follows the configured API origin: fetched relative it belonged to the Next host,
  // which has no such route whenever the API is served from another origin.
  const openApiUrl = openApiDocumentUrl(process.env.NEXT_PUBLIC_API_BASE_URL);

  const load = async () => {
    const signal = requestAbort.begin();
    if (!user) {
      setLoading(false);
      setLogs([]);
      return;
    }
    const requestId = requestGuard.begin();
    setLoading(true);
    setError(null);
    try {
      const auditItems = await listAuditLogs(user.uid, 120, signal);
      if (!requestGuard.isCurrent(requestId)) return;
      setLogs(auditItems);
    } catch (err) {
      if (requestGuard.isCurrent(requestId)) setError(formatAppError(err, locale));
    } finally {
      if (requestGuard.isCurrent(requestId)) setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    return () => {
      requestAbort.abort();
      requestGuard.invalidate();
    };
  }, [user?.uid]);

  const { rows, pagination } = usePagedList(logs);

  return (
    <div className="crm-page-stack">
      <PageHeader
        title={t('reports.title')}
        subtitle={t('reports.subtitle')}
        actions={
          <PageHeaderActions>
            <SegmentedControl
              value={tab}
              onChange={setTab}
              options={[
                { value: 'audit', label: t('reports.auditLogTab') },
                { value: 'market', label: t('reports.marketTab') },
                { value: 'messages', label: t('reports.messagesTab') },
                { value: 'openapi', label: t('reports.apiDocsTab') },
              ]}
            />
          </PageHeaderActions>
        }
      />

      {tab === 'market' ? (
        <MarketPerformancePanel />
      ) : tab === 'messages' ? (
        <OutgoingMessagesPanel timezone={timezone} />
      ) : tab === 'openapi' && user ? (
        <ApiReferencePanel url={openApiUrl} />
      ) : loading ? (
        <LoadingState rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />
      ) : tab === 'audit' ? (
        <>
          <DataCard
            title={t('reports.auditLogTab')}
            count={logs.length}
            empty={
              logs.length === 0 ? (
                <EmptyState icon={Shield} title={t('common.noData')} description={t('reports.auditEmpty')} />
              ) : null
            }
          >
            <Table
              className="text-start text-xs"
              containerClassName="rounded-none border-0 shadow-none"
            >
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)]">
                  <th
                    scope="col"
                    className="py-[calc(var(--space-2)+var(--space-px)+var(--space-px))] px-[var(--space-3)] text-start font-medium"
                  >
                    {t('common.createdAt')}
                  </th>
                  <th
                    scope="col"
                    className="py-[calc(var(--space-2)+var(--space-px)+var(--space-px))] px-[var(--space-3)] text-start font-medium"
                  >
                    {t('reports.actor')}
                  </th>
                  <th
                    scope="col"
                    className="py-[calc(var(--space-2)+var(--space-px)+var(--space-px))] px-[var(--space-3)] text-start font-medium"
                  >
                    {t('reports.action')}
                  </th>
                  <th
                    scope="col"
                    className="py-[calc(var(--space-2)+var(--space-px)+var(--space-px))] px-[var(--space-3)] text-start font-medium"
                  >
                    {t('reports.entity')}
                  </th>
                  <th
                    scope="col"
                    className="py-[calc(var(--space-2)+var(--space-px)+var(--space-px))] px-[var(--space-3)] text-start font-medium"
                  >
                    {t('reports.changedFields')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {rows.map((log) => (
                  <tr key={log.id} className="hover:bg-[var(--surface-muted)]">
                    <td className="py-[calc(var(--space-2)+var(--space-px)+var(--space-px))] px-[var(--space-3)] tabular-nums whitespace-nowrap text-[var(--muted-foreground)]">
                      {formatDateTime(log.createdAt, locale, timezone)}
                    </td>
                    <td className="py-[calc(var(--space-2)+var(--space-px)+var(--space-px))] px-[var(--space-3)] font-mono-tech">
                      {log.actorLabel}
                    </td>
                    <td className="py-[calc(var(--space-2)+var(--space-px)+var(--space-px))] px-[var(--space-3)] text-[var(--accent-text)] font-medium">
                      {log.action}
                    </td>
                    <td className="py-[calc(var(--space-2)+var(--space-px)+var(--space-px))] px-[var(--space-3)]">
                      {log.entity} ·{' '}
                      <span className="font-mono-tech text-[var(--muted-foreground)]">{log.entityId.slice(0, 8)}</span>
                    </td>
                    <td className="py-[calc(var(--space-2)+var(--space-px)+var(--space-px))] px-[var(--space-3)] font-mono-tech text-[var(--muted-foreground)]">
                      {log.changedFields.join(', ') || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </DataCard>
          {logs.length > 0 && <DataPagination {...pagination} locale={locale} />}
        </>
      ) : null}
    </div>
  );
}

export function ApiReferencePanel({ url }: { url: string }) {
  const { t } = useI18n();
  const [document, setDocument] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setDocument(null);
    setFailed(false);
    void fetch(url, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('API reference unavailable');
        return response.json();
      })
      .then((value: unknown) => {
        if (!controller.signal.aborted) setDocument(JSON.stringify(value, null, 2));
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [url, revision]);

  return (
    <SectionCard icon={FileCode2} title={<bdi>/api/v1/openapi.json</bdi>}
      actions={<a href={url} target="_blank" rel="noopener noreferrer"
        className="text-xs text-[var(--accent-text)] hover:underline">{t('reports.openRaw')}</a>}>
      {failed ? (
        <ErrorState message={t('reports.specUnavailable')} onRetry={() => setRevision((value) => value + 1)}
          retryLabel={t('common.retry')} />
      ) : document === null ? <LoadingState rows={6} /> : (
        <pre dir="ltr" className="max-h-[var(--dialog-max-block-compact)] crm-code-surface p-[var(--space-4)] text-xs font-mono-tech">
          {document}
        </pre>
      )}
    </SectionCard>
  );
}
