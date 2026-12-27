'use client';
import { GitBranch } from 'lucide-react';
import { EmptyState } from '@aqar/ui/primitives';
import { Alert } from '@aqar/ui/layout';
import { DataCard, LoadMoreCard, RecordItem, RecordList, SectionCard, SplitLayout } from '@aqar/ui/workspace';
import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '@aqar/i18n';
import { createRequestSequenceGuard, formatAppError } from '@aqar/shared-utils';
import { formatDateTime } from '@aqar/ui/formatting';
import { Button, Dialog, ErrorState, LoadingState, SegmentedControl, StatusText } from '@aqar/ui/primitives';
import { WorkflowStageControls } from './WorkflowStageControls';
import {
  controlWorkflow,
  getWorkflowInstance,
  listWorkflowInstances,
  type WorkflowFilter,
  type WorkflowInstance,
  type WorkflowSummary,
} from './workflowService';

const PAGE = 50;
const MAX = 200;

export function workflowTone(status: string): 'success' | 'warning' | 'error' | 'info' | 'neutral' {
  if (status === 'completed' || status === 'published') return 'success';
  if (status === 'paused') return 'warning';
  if (status === 'rejected') return 'error';
  return status === 'active' || status === 'draft' ? 'info' : 'neutral';
}

/**
 * Every workflow that was started, the one that has waited longest in its stage first.
 *
 * `openedId` is the workflow the reader is on. A workflow just started is opened by its id like any
 * other, so what is on screen is always what the server holds.
 */
export function WorkflowInstancesPanel({
  openedId,
  onOpen,
  timezone,
}: {
  openedId: string | null;
  onOpen: (id: string | null) => void;
  timezone: string;
}) {
  const { t, locale } = useI18n();
  const [query, setQuery] = useState<{ filter: WorkflowFilter; limit: number }>({ filter: 'open', limit: PAGE });
  const [page, setPage] = useState<{ instances: WorkflowSummary[]; hasMore: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const guard = useMemo(() => createRequestSequenceGuard(), []);

  // The list is read again on the way back from a workflow, which may have moved while it was open.
  useEffect(() => {
    if (openedId) return;
    const request = guard.begin();
    setError(null);
    listWorkflowInstances(query.filter, query.limit)
      .then((next) => {
        if (guard.isCurrent(request)) setPage(next);
      })
      .catch((err) => {
        if (guard.isCurrent(request)) setError(formatAppError(err, locale));
      });
  }, [openedId, query, reload, guard, locale]);

  if (openedId) return <OpenWorkflow key={openedId} id={openedId} onBack={() => onOpen(null)} />;

  const at = (key: string, date: string) =>
    t(key).replace('{date}', () => formatDateTime(new Date(date), locale, timezone));
  return (
    <>
      <DataCard
        title={t('workflows.running')}
        loading={!page}
        loadingRows={3}
        error={error}
        onRetry={() => setReload((count) => count + 1)}
        actions={
          <SegmentedControl
            value={query.filter}
            onChange={(filter) => {
              setPage(null);
              setQuery({ filter, limit: PAGE });
            }}
            options={[
              { value: 'open', label: t('workflows.filterOpen') },
              { value: 'completed', label: t('workflows.filterCompleted') },
              { value: 'cancelled', label: t('workflows.filterCancelled') },
              { value: 'all', label: t('workflows.filterAll') },
            ]}
          />
        }
        empty={
          page?.instances.length === 0 ? (
            <EmptyState
              icon={GitBranch}
              title={t(query.filter === 'open' ? 'workflows.noneOpen' : 'workflows.noneMatching')}
            />
          ) : null
        }
      >
        <RecordList label={t('workflows.running')}>
          {page?.instances.map((item) => (
            <RecordItem
              key={item.id}
              title={<bdi>{item.title}</bdi>}
              detail={
                <>
                  <p dir="auto">{`${item.templateName} · v${item.versionNo} · ${item.stageName}`}</p>
                  <p>
                    {item.stageEnteredAt
                      ? at('workflows.stageSince', item.stageEnteredAt)
                      : at('workflows.startedOn', item.startedAt)}
                  </p>
                </>
              }
              status={
                <>
                  {item.awaitingApproval && <StatusText tone="warning">{t('workflows.awaitingApproval')}</StatusText>}
                  {item.dueAt && item.status === 'active' && new Date(item.dueAt) < new Date() && (
                    <StatusText tone="error">{t('workflows.overdue')}</StatusText>
                  )}
                  <StatusText tone={workflowTone(item.status)}>{t(`workflows.statuses.${item.status}`)}</StatusText>
                </>
              }
              actions={
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`${t('workflows.open')}: ${item.title}`}
                  onClick={() => onOpen(item.id)}
                >
                  {t('workflows.open')}
                </Button>
              }
            />
          ))}
        </RecordList>
      </DataCard>
      {!error && page?.hasMore && query.limit < MAX && (
        <LoadMoreCard
          shown={page.instances.length}
          hasMore
          label={t('workflows.showMore')}
          onMore={() => setQuery((held) => ({ ...held, limit: Math.min(held.limit + PAGE, MAX) }))}
        />
      )}
    </>
  );
}

/** One workflow: the stage it is in, what that stage asks for, and every stage it has been through. */
function OpenWorkflow({ id, onBack }: { id: string; onBack: () => void }) {
  const { t, locale } = useI18n();
  const [instance, setInstance] = useState<WorkflowInstance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let current = true;
    setError(null);
    getWorkflowInstance(id)
      .then((next) => {
        if (current) setInstance(next);
      })
      .catch((err) => {
        if (current) setError(formatAppError(err, locale));
      });
    return () => {
      current = false;
    };
  }, [id, reload, locale]);

  const control = async (operation: 'pause' | 'resume' | 'cancel') => {
    if (!instance) return;
    setBusy(true);
    setError(null);
    try {
      setInstance(await controlWorkflow(instance, operation));
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setBusy(false);
      setCancelling(false);
    }
  };

  const back = (
    <Button size="sm" variant="ghost" onClick={onBack}>
      {t('workflows.back')}
    </Button>
  );
  if (!instance) {
    return (
      <SectionCard title={t('workflows.running')} actions={back}>
        {error ? (
          <ErrorState message={error} onRetry={() => setReload((count) => count + 1)} retryLabel={t('common.retry')} />
        ) : (
          <LoadingState rows={3} />
        )}
      </SectionCard>
    );
  }
  const open = instance.status === 'active' || instance.status === 'paused';
  return (
    <>
      {error && <Alert tone="error">{error}</Alert>}
      <SplitLayout
        main={
          <SectionCard
            title={<bdi>{instance.title}</bdi>}
            actions={
              <>
                {back}
                {open && (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void control(instance.status === 'paused' ? 'resume' : 'pause')}
                    >
                      {t(instance.status === 'paused' ? 'workflows.resume' : 'workflows.pause')}
                    </Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => setCancelling(true)}>
                      {t('workflows.cancel')}
                    </Button>
                  </>
                )}
              </>
            }
          >
            <StatusText tone={workflowTone(instance.status)}>{t(`workflows.statuses.${instance.status}`)}</StatusText>
            <WorkflowStageControls
              key={instance.runs?.find((run) => run.status === 'active')?.id ?? instance.id}
              instance={instance}
              onChange={setInstance}
            />
          </SectionCard>
        }
        aside={
          <DataCard title={t('workflows.stages')} count={instance.runs?.length ?? 0}>
            <RecordList label={t('workflows.stages')}>
              {(instance.runs ?? []).map((stage) => (
                <RecordItem
                  key={stage.id}
                  title={<bdi>{stage.stageName}</bdi>}
                  status={
                    <StatusText tone={workflowTone(stage.status)}>{t(`workflows.statuses.${stage.status}`)}</StatusText>
                  }
                />
              ))}
            </RecordList>
          </DataCard>
        }
      />
      <Dialog
        open={cancelling}
        onClose={() => setCancelling(false)}
        title={t('workflows.cancelTitle')}
        closeLabel={t('workflows.close')}
        footer={
          <div className="crm-row" data-justify="end">
            <Button variant="ghost" onClick={() => setCancelling(false)}>
              {t('workflows.keep')}
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void control('cancel')}>
              {t('workflows.cancel')}
            </Button>
          </div>
        }
      >
        <p className="text-sm">{t('workflows.cancelBody')}</p>
      </Dialog>
    </>
  );
}
