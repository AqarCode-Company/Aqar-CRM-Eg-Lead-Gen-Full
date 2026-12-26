'use client';
import { useState } from 'react';
import { callApi } from '@aqar/api-client';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { Button, FormField, Input, Textarea } from '@aqar/ui/primitives';
import { newIdempotencyKey, type WorkflowInstance } from './workflowService';

export function WorkflowStageControls({ instance, onChange }: {
  instance: WorkflowInstance;
  onChange: (next: WorkflowInstance) => void;
}) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const [inputs, setInputs] = useState('{}');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (action: 'workflow-transition' | 'workflow-approval-request' | 'workflow-approval-decide', extra: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const result = await callApi<{ instance: WorkflowInstance }>(action, {
        instanceId: instance.id, expectedVersion: instance.version, idempotencyKey: newIdempotencyKey(), ...extra,
      });
      onChange(result.instance);
    } catch (err) { setError(formatAppError(err, locale)); }
    finally { setBusy(false); }
  };
  const withInputs = (action: 'workflow-transition' | 'workflow-approval-request', extra: Record<string, unknown> = {}) => {
    try {
      const parsed: unknown = JSON.parse(inputs);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid JSON object');
      void run(action, { ...extra, inputs: parsed });
    } catch { setError(ar ? 'أدخل كائن JSON صالحًا للمدخلات.' : 'Enter a valid JSON object for the inputs.'); }
  };
  if (instance.status !== 'active') return null;
  const pending = (instance.approvals ?? []).filter((approval) => approval.status === 'pending');
  return <section className="crm-stack">
    <h3>{ar ? 'إجراءات المرحلة' : 'Stage actions'} · {instance.currentStageName}</h3>
    {error && <p role="alert">{error}</p>}
    <FormField label={ar ? 'مدخلات المرحلة (JSON)' : 'Stage inputs (JSON)'}>
      <Textarea value={inputs} onChange={(e) => setInputs(e.target.value)} />
    </FormField>
    <div className="crm-row">
      {(instance.transitions ?? []).map((transition) => <Button key={transition.key} disabled={busy}
        onClick={() => withInputs('workflow-transition', { transitionKey: transition.key })}>
        {ar ? 'انتقال إلى' : 'Move to'} {transition.targetName}
      </Button>)}
      {instance.approvalRequired && <Button variant="secondary" disabled={busy} onClick={() => withInputs('workflow-approval-request')}>
        {ar ? 'طلب اعتماد' : 'Request approval'}
      </Button>}
    </div>
    {pending.length > 0 && <FormField label={ar ? 'ملاحظة القرار' : 'Decision note'}>
      <Input value={note} onChange={(e) => setNote(e.target.value)} />
    </FormField>}
    {pending.map((approval) => <div key={approval.id} className="crm-row">
      <Button disabled={busy} onClick={() => void run('workflow-approval-decide', { approvalId: approval.id, decision: 'approved', note })}>{ar ? 'اعتماد' : 'Approve'}</Button>
      <Button variant="secondary" disabled={busy} onClick={() => void run('workflow-approval-decide', { approvalId: approval.id, decision: 'rejected', note })}>{ar ? 'رفض' : 'Reject'}</Button>
    </div>)}
  </section>;
}
