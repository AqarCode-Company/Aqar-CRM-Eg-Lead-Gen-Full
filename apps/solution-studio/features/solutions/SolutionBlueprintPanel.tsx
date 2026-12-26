'use client';
import { useCallback, useEffect, useState } from 'react';
import { callApi } from '@aqar/api-client';
import type { Locale } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { Button, FormField, Input } from '@aqar/ui/primitives';

interface Blueprint { id: string }
interface Step { id: string; name: string; position: number }
interface Feature { id: string; title: string }

export function SolutionBlueprintPanel({ briefId, locale }: { briefId: string; locale: Locale }) {
  const copy = locale === 'ar'
    ? { title: 'مخطط التسليم', create: 'إنشاء مخطط', step: 'اسم الخطوة', add: 'إضافة خطوة', up: 'تحريك لأعلى', down: 'تحريك لأسفل', features: 'خصائص الحل', feature: 'اسم الخاصية', addFeature: 'إضافة خاصية' }
    : { title: 'Delivery blueprint', create: 'Create blueprint', step: 'Step name', add: 'Add step', up: 'Move up', down: 'Move down', features: 'Solution features', feature: 'Feature title', addFeature: 'Add feature' };
  const [blueprint, setBlueprint] = useState<Blueprint | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [features, setFeatures] = useState<Feature[]>([]);
  const [name, setName] = useState('');
  const [feature, setFeature] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [plan, list] = await Promise.all([
      callApi<{ blueprint: Blueprint | null; steps: Step[] }>('solution-blueprint-get', { briefId }),
      callApi<{ features: Feature[] }>('solution-features-page', { briefId }),
    ]);
    setBlueprint(plan.blueprint);
    setSteps(plan.steps ?? []);
    setFeatures(list.features ?? []);
  }, [briefId]);
  useEffect(() => {
    let active = true;
    void load().catch((err: unknown) => { if (active) setError(formatAppError(err, locale)); });
    return () => { active = false; };
  }, [load, locale]);
  const run = async (action: 'solution-feature-save' | 'solution-blueprint-save' | 'solution-blueprint-step-save', payload: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await callApi(action, payload);
      await load();
      return true;
    } catch (err) {
      setError(formatAppError(err, locale));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const swap = (index: number, offset: number) => {
    const step = steps[index];
    const other = steps[index + offset];
    if (step && other) void run('solution-blueprint-step-save', { id: step.id, swapWithId: other.id });
  };
  return <section className="crm-foundation-card">
    <h2 className="crm-foundation-title">{copy.features}</h2>
    {error && <p role="alert">{error}</p>}
    <ul className="crm-stack">{features.map((item) => <li key={item.id}>{item.title}</li>)}</ul>
    <FormField label={copy.feature}><Input value={feature} onChange={(e) => setFeature(e.target.value)} /></FormField>
    <Button disabled={busy || !feature.trim()} onClick={() => void run('solution-feature-save', { briefId, title: feature.trim() }).then((ok) => { if (ok) setFeature(''); })}>{copy.addFeature}</Button>
    <h2 className="crm-foundation-title">{copy.title}</h2>
    {!blueprint ? <Button disabled={busy} onClick={() => void run('solution-blueprint-save', { briefId })}>{copy.create}</Button> : <>
      <ol className="crm-stack">
        {steps.map((step, index) => <li key={step.id} className="crm-row">
          <span>{step.name}</span>
          <Button type="button" variant="secondary" disabled={busy || index === 0} onClick={() => swap(index, -1)}>{copy.up}</Button>
          <Button type="button" variant="secondary" disabled={busy || index === steps.length - 1} onClick={() => swap(index, 1)}>{copy.down}</Button>
        </li>)}
      </ol>
      <FormField label={copy.step}><Input value={name} onChange={(e) => setName(e.target.value)} /></FormField>
      <Button disabled={busy || !name.trim()} onClick={() => void run('solution-blueprint-step-save', { blueprintId: blueprint.id, name: name.trim() }).then((ok) => { if (ok) setName(''); })}>{copy.add}</Button>
    </>}
  </section>;
}
