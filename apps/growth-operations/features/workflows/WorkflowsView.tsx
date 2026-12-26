'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { WorkflowStageControls } from './WorkflowStageControls';
import { GitBranch } from 'lucide-react';
import { formatAppError } from '@aqar/shared-utils';
import { useI18n } from '@aqar/i18n';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  LoadingState,
  Select,
  StatusText,
} from '@aqar/ui/primitives';
import { PageHeader } from '@aqar/ui/page-header';
import {
  getWorkflowInstance,
  listWorkflowTemplates,
  newIdempotencyKey,
  seedValidationTemplate,
  startWorkflow,
  type WorkflowInstance,
  type WorkflowTemplate,
} from './workflowService';

/**
 * The workflow screens.
 *
 * A workflow is a template with published versions and, once started, an instance that moves through
 * stages. The screen shows the templates the workspace has, starts an instance from a published
 * version, and then reads the instance back so the reader can see where it is. Everything is a real
 * row in the workflow tables; nothing here keeps its own copy of the state.
 */
export function WorkflowsView() {
  const { t, locale } = useI18n();
  const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
  const [instance, setInstance] = useState<WorkflowInstance | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    template.versions
      .filter((version) => version.status === 'published')
      .map((version) => ({ template, version })),
  );

  const seed = async () => {
    setBusy(true);
    try {
      await seedValidationTemplate();
      await load();
    } catch (err) {
      setError(formatAppError(err, locale));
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
      setInstance(await getWorkflowInstance(started.id));
      startRequest.current = null;
      setTitle('');
      setError(null);
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="crm-page-stack">
      <PageHeader title={t('workflows.title')} subtitle={t('workflows.subtitle')} />

      {loading ? (
        <LoadingState rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />
      ) : (
        <>
          {templates.length === 0 ? (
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
          ) : (
            <Card className="crm-panel">
              <h2 className="crm-foundation-title">{t('workflows.templates')}</h2>
              <ul className="crm-stack">
                {templates.map((template) => (
                  <li className="crm-row" data-justify="between" key={template.id}>
                    <span className="crm-foundation-text" dir="auto">
                      {template.name}
                    </span>
                    <span className="crm-row">
                      {template.versions.map((version) => (
                        <StatusText
                          key={version.id}
                          tone={version.status === 'published' ? 'success' : 'info'}
                        >
                          v{version.versionNo} · {version.status}
                        </StatusText>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {published.length > 0 && (
            <Card className="crm-panel">
              <h2 className="crm-foundation-title">{t('workflows.start')}</h2>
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
            </Card>
          )}

          {instance && (
            <Card className="crm-panel">
              <h2 className="crm-foundation-title" dir="auto">
                {instance.title}
              </h2>
              <div className="crm-row">
                <StatusText tone={instance.status === 'completed' ? 'success' : 'info'}>
                  {instance.status}
                </StatusText>
              </div>
              <WorkflowStageControls key={instance.runs?.find((run) => run.status === 'active')?.id ?? instance.id} instance={instance} onChange={setInstance} />
              {instance.runs && instance.runs.length > 0 && (
                <ul className="crm-stack">
                  {instance.runs.map((stage) => (
                    <li className="crm-row" data-justify="between" key={stage.id}>
                      <span className="crm-foundation-text" dir="auto">
                        {stage.stageName}
                      </span>
                      <StatusText tone={stage.status === 'completed' ? 'success' : 'info'}>
                        {stage.status}
                      </StatusText>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
