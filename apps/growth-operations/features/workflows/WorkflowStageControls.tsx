'use client';
import { useState } from 'react';
import { callApi } from '@aqar/api-client';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { Checkbox } from '@aqar/ui/choice';
import { Button, FormField, Input, Select, Textarea } from '@aqar/ui/primitives';
import { newIdempotencyKey, type WorkflowInputField, type WorkflowInstance } from './workflowService';

type Action =
  | 'workflow-transition'
  | 'workflow-complete'
  | 'workflow-approval-request'
  | 'workflow-approval-decide';

/** Text above this length gets a multi-line control. */
const SINGLE_LINE_MAX = 200;

/** Input keys are snake_case identifiers; the template carries no display label for them. */
function fieldLabel(key: string): string {
  return key.replace(/[_-]+/g, ' ');
}

/** What the server already holds for this stage run, as the text each control edits. */
function initialValues(instance: WorkflowInstance): Record<string, string> {
  const saved = instance.runs?.find((run) => run.status === 'active')?.inputData ?? {};
  return Object.fromEntries(
    Object.keys(instance.inputSchema).map((key) => [key, saved[key] == null ? '' : String(saved[key])]),
  );
}

/**
 * The actions a stage offers, over the inputs its template defines.
 *
 * The parent keys this component by the active stage run, so moving to another stage starts from
 * that stage's own inputs rather than from whatever was typed for the previous one.
 */
export function WorkflowStageControls({ instance, onChange }: {
  instance: WorkflowInstance;
  onChange: (next: WorkflowInstance) => void;
}) {
  const { t, locale } = useI18n();
  const [values, setValues] = useState(() => initialValues(instance));
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (instance.status !== 'active') return null;

  const fields = Object.entries(instance.inputSchema);
  const runId = instance.runs?.find((run) => run.status === 'active')?.id;
  const approvals = (instance.approvals ?? []).filter((approval) => approval.stageRunId === runId);
  const pending = approvals.find((approval) => approval.status === 'pending');
  const approved = approvals[approvals.length - 1]?.status === 'approved';
  const blocked = instance.approvalRequired && !approved;

  const run = async (action: Action, extra: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const result = await callApi<{ instance: WorkflowInstance }>(action, {
        instanceId: instance.id,
        expectedVersion: instance.version,
        idempotencyKey: newIdempotencyKey(),
        ...extra,
      });
      setNote('');
      onChange(result.instance);
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const submit = (action: Action, extra: Record<string, unknown> = {}, alsoRequired: string[] = []) => {
    const inputs: Record<string, unknown> = {};
    const found: Record<string, string> = {};
    for (const [key, field] of fields) {
      const value = values[key] ?? '';
      if (field.type === 'boolean') {
        inputs[key] = value === 'true';
      } else if (!value.trim()) {
        if (field.required || alsoRequired.includes(key)) found[key] = t('workflows.fieldRequired');
        // Null clears a value saved earlier; leaving the key out would keep the old one.
        else inputs[key] = null;
      } else if (field.type === 'number') {
        if (Number.isFinite(Number(value))) inputs[key] = Number(value);
        else found[key] = t('workflows.fieldNumber');
      } else {
        inputs[key] = value;
      }
    }
    setProblems(found);
    if (Object.keys(found).length === 0) void run(action, { ...extra, inputs });
  };

  const set = (key: string, value: string) => setValues((previous) => ({ ...previous, [key]: value }));

  const control = (key: string, field: WorkflowInputField) => {
    const value = values[key] ?? '';
    if (field.enum) {
      return (
        <Select value={value} disabled={busy} onValueChange={(next) => set(key, next)}>
          <option value="">{t('workflows.choose')}</option>
          {field.enum.map((option) => (
            <option key={String(option)} value={String(option)}>{fieldLabel(String(option))}</option>
          ))}
        </Select>
      );
    }
    if (field.type === 'number') {
      return <Input inputMode="decimal" value={value} disabled={busy} onChange={(event) => set(key, event.target.value)} />;
    }
    const shared = { value, disabled: busy, maxLength: field.maxLength, dir: 'auto' as const };
    return (field.maxLength ?? Infinity) > SINGLE_LINE_MAX
      ? <Textarea {...shared} onChange={(event) => set(key, event.target.value)} />
      : <Input {...shared} onChange={(event) => set(key, event.target.value)} />;
  };

  return (
    <section className="crm-stack">
      <h3 dir="auto">{t('workflows.stageActions')} · {instance.currentStageName}</h3>
      {error && <p role="alert">{error}</p>}
      {fields.map(([key, field]) => field.type === 'boolean' && !field.enum ? (
        <Checkbox key={key} label={fieldLabel(key)} disabled={busy} checked={values[key] === 'true'}
          onChange={(event) => set(key, String(event.target.checked))} />
      ) : (
        <FormField key={key} label={fieldLabel(key)} error={problems[key]}
          required={field.required || (instance.transitions ?? []).some((item) => item.requiredInputs.includes(key))}>
          {control(key, field)}
        </FormField>
      ))}
      <div className="crm-row">
        {(instance.transitions ?? []).map((transition) => (
          <Button key={transition.key} disabled={busy || blocked}
            onClick={() => submit('workflow-transition', { transitionKey: transition.key }, transition.requiredInputs)}>
            {t('workflows.moveTo').replace('{stage}', transition.targetName)}
          </Button>
        ))}
        {instance.isTerminal && (
          <Button disabled={busy || blocked} onClick={() => submit('workflow-complete')}>{t('workflows.complete')}</Button>
        )}
        {blocked && !pending && (
          <Button variant="secondary" disabled={busy} onClick={() => submit('workflow-approval-request')}>
            {t('workflows.requestApproval')}
          </Button>
        )}
      </div>
      {pending && (
        <>
          <p>{t('workflows.approvalPending')}</p>
          <FormField label={t('workflows.decisionNote')}>
            <Input value={note} disabled={busy} maxLength={2000} dir="auto" onChange={(event) => setNote(event.target.value)} />
          </FormField>
          <div className="crm-row">
            <Button disabled={busy} onClick={() => void run('workflow-approval-decide', { approvalId: pending.id, decision: 'approved', note })}>
              {t('workflows.approve')}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => void run('workflow-approval-decide', { approvalId: pending.id, decision: 'rejected', note })}>
              {t('workflows.reject')}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
