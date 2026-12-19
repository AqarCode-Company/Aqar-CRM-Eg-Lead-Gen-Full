import { useEffect, useState } from 'react';
import { FileCode2, Shield } from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { Table } from '../../components/ui/Controls';
import { formatAppError } from '../../lib/errors';
import { createAbortableRequestController, createRequestSequenceGuard } from '../../lib/requestSequence';
import { formatDateTime } from '../../lib/formatting';
import { listAuditLogs } from '../../services/crmService';
import type { AuditLog } from '../../types/crm';
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  SegmentedControl,
} from '../../components/ui/Primitives';
import { PageHeader } from '../../components/ui/PageHeader';
import { PageHeaderActions } from '../../components/ui/PageHeaderActions';

export function ReportsView({ timezone }: { timezone: string }) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<'audit' | 'openapi'>('audit');
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [openApiJson, setOpenApiJson] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [requestGuard] = useState(createRequestSequenceGuard);
  const [requestAbort] = useState(createAbortableRequestController);

  const load = async () => {
    const signal = requestAbort.begin();
    if (!user) {
      setLoading(false);
      setLogs([]);
      setOpenApiJson('');
      return;
    }
    const requestId = requestGuard.begin();
    setLoading(true);
    setError(null);
    try {
      const [auditItems, apiResp] = await Promise.all([
        listAuditLogs(user.uid, 120, signal),
        fetch('/api/v1/openapi.json', { signal }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);
      if (!requestGuard.isCurrent(requestId)) return;
      setLogs(auditItems);
      if (apiResp) setOpenApiJson(JSON.stringify(apiResp, null, 2));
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
              { value: 'openapi', label: t('reports.apiDocsTab') },
            ]}
          />
          </PageHeaderActions>
        }
      />

      {loading ? (
        <LoadingState rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />
      ) : tab === 'audit' ? (
        logs.length === 0 ? (
          <EmptyState icon={Shield} headingLevel={2} title={t('common.noData')} />
        ) : (
          <div className="crm-table-workspace">
          <Card className="crm-table-frame overflow-hidden p-0">
            <Table
              className="text-start text-xs"
              scroll="compact" containerClassName="rounded-none border-0 shadow-none"
            >
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)]">
                  <th scope="col" className="py-2.5 px-3 text-start font-medium">{t('common.createdAt')}</th>
                  <th scope="col" className="py-2.5 px-3 text-start font-medium">{t('reports.actor')}</th>
                  <th scope="col" className="py-2.5 px-3 text-start font-medium">{t('reports.action')}</th>
                  <th scope="col" className="py-2.5 px-3 text-start font-medium">{t('reports.entity')}</th>
                  <th scope="col" className="py-2.5 px-3 text-start font-medium">{t('reports.changedFields')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[var(--surface-muted)]">
                    <td className="py-2.5 px-3 font-mono-tech tabular-nums whitespace-nowrap text-[var(--muted-foreground)]">
                      {formatDateTime(log.createdAt, locale, timezone)}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tech">{log.actorLabel}</td>
                    <td className="py-2.5 px-3 text-[var(--accent-text)] font-medium">{log.action}</td>
                    <td className="py-2.5 px-3">
                      {log.entity} · <span className="font-mono-tech text-[var(--muted-foreground)]">{log.entityId.slice(0, 8)}</span>
                    </td>
                    <td className="py-2.5 px-3 font-mono-tech text-[var(--muted-foreground)]">
                      {log.changedFields.join(', ') || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
          </div>
        )
      ) : (
        <Card className="crm-panel">
          <div className="flex items-center justify-between">
            <div className="crm-row text-sm font-semibold" data-wrap="false">
              <FileCode2 className="w-4 h-4 text-[var(--accent-text)]" />
              <span>/api/v1/openapi.json</span>
            </div>
            <a
              href="/api/v1/openapi.json"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-[var(--accent-text)] hover:underline"
            >
              Open Raw JSON
            </a>
          </div>
          <pre
            dir="ltr"
            className="max-h-[var(--dialog-max-block-compact)] crm-code-surface p-4 text-xs font-mono-tech"
          >
            {openApiJson || 'OpenAPI spec unavailable'}
          </pre>
        </Card>
      )}
    </div>
  );
}
