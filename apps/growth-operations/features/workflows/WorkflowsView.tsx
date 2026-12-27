'use client';
import { Alert } from '@aqar/ui/layout';
import { DataCard, RecordItem, RecordList, SectionCard, SplitLayout } from '@aqar/ui/workspace';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AutomaticWorkPanel } from './AutomaticWorkPanel';
import { WorkflowInstancesPanel } from './WorkflowInstancesPanel';
import { GitBranch } from 'lucide-react';
import { formatAppError } from '@aqar/shared-utils';
import { useI18n } from '@aqar/i18n';
import {
  Button,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  LoadingState,
  SegmentedControl,
  Select,
  StatusText,
} from '@aqar/ui/primitives';
import { PageHeader } from '@aqar/ui/page-header';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';
import {
  listWorkflowTemplates,
  newIdempotencyKey,
  seedValidationTemplate,
  startWorkflow,
  type WorkflowTemplate,
} from './workflowService';

/**
 * The workflow screens.
 *
 * A workflow is a template with published versions and, once started, an instance that moves through
 * stages. The screen shows the templates the workspace has, starts an instance from a published
 * version, and lists every one that was started so the reader can come back to it. Everything is a real
 * row in the workflow tables; nothing here keeps its own copy of the state.
 */
export function WorkflowsView({ timezone }: { timezone: string }) {
  const { t, locale } = useI18n();
  const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [tab, setTab] = useState<'workflows' | 'automatic'>('workflows');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A refused start or seed stays beside what was typed; only a failed read replaces the screen.
  const [startError, setStartError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [versionId, setVersionId] = useState('');
  const startRequest = useRef<{ input: string; key: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setTemplates(await listWorkflowTemplates());
      setError(null);
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setLoading(false);
    }
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load]);

  const published = templates.flatMap((template) =>
    template.versions.filter((version) => version.status === 'published').map((version) => ({ template, version })),
  );

  const seed = async () => {
    setBusy(true);
    try {
      await seedValidationTemplate();
      await load();
    } catch (err) {
      setStartError(formatAppError(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const start = async () => {
    const chosen = versionId || published[0]?.version.id || '';
    if (!chosen || !title.trim()) return;
    const input = JSON.stringify([chosen, title.trim()]);
    if (startRequest.current?.input !== input) {
      startRequest.current = { input, key: newIdempotencyKey() };
    }
    setBusy(true);
    try {
      const started = await startWorkflow({
        templateVersionId: chosen,
        title: title.trim(),
        idempotencyKey: startRequest.current.key,
      });
      setOpenedId(started.id);
      startRequest.current = null;
      setTitle('');
      setStartError(null);
    } catch (err) {
      setStartError(formatAppError(err, locale));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="crm-page-stack">
      <PageHeader
        title={t('workflows.title')}
        subtitle={t('workflows.subtitle')}
        actions={
          <PageHeaderActions>
            <SegmentedControl
              value={tab}
              onChange={setTab}
              options={[
                { value: 'workflows', label: t('workflows.tabWorkflows') },
                { value: 'automatic', label: t('workflows.tabAutomatic') },
              ]}
            />
          </PageHeaderActions>
        }
      />

      {tab === 'automatic' ? (
        <AutomaticWorkPanel timezone={timezone} />
      ) : loading ? (
        <LoadingState rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />
      ) : (
        <>
          {startError && <Alert tone="error">{startError}</Alert>}
          {templates.length === 0 && (
            <EmptyState
              icon={GitBranch}
              headingLevel={2}
              title={t('workflows.empty')}
              description={t('workflows.emptyHint')}
              action={
                <Button disabled={busy} onClick={() => void seed()}>
                  {t('workflows.seed')}
                </Button>
              }
            />
          )}
          {openedId ? (
            <WorkflowInstancesPanel openedId={openedId} onOpen={setOpenedId} timezone={timezone} />
          ) : (
            templates.length > 0 && (
              <SplitLayout
                main={<WorkflowInstancesPanel openedId={null} onOpen={setOpenedId} timezone={timezone} />}
                aside={
                  <>
                    {published.length > 0 && (
                      <SectionCard title={t('workflows.start')}>
                        <div className="crm-stack">
                          <FormField label={t('workflows.version')} required>
                            <Select value={versionId} onChange={(event) => setVersionId(event.target.value)}>
                              {published.map(({ template, version }) => (
                                <option key={version.id} value={version.id}>
                                  {template.name} · v{version.versionNo}
                                </option>
                              ))}
                            </Select>
                          </FormField>
                          <FormField label={t('workflows.instanceTitle')} required>
                            <Input value={title} onChange={(event) => setTitle(event.target.value)} />
                          </FormField>
                          <Button disabled={busy || !title.trim()} onClick={() => void start()}>
                            {t('workflows.startAction')}
                          </Button>
                        </div>
                      </SectionCard>
                    )}
                    <DataCard title={t('workflows.templates')} count={templates.length}>
                      <RecordList label={t('workflows.templates')}>
                        {templates.map((template) => (
                          <RecordItem
                            key={template.id}
                            title={<bdi>{template.name}</bdi>}
                            status={template.versions.map((version) => (
                              <StatusText key={version.id} tone={version.status === 'published' ? 'success' : 'info'}>
                                {`v${version.versionNo} · ${t(`workflows.statuses.${version.status}`)}`}
                              </StatusText>
                            ))}
                          />
                        ))}
                      </RecordList>
                    </DataCard>
                  </>
                }
              />
            )
          )}
        </>
      )}
    </div>
  );
}
