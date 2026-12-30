'use client';
import { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { callApi } from '@aqar/api-client';
import type { Locale } from '@aqar/i18n';
import { HOSPITALITY_BLUEPRINTS, isHospitalityBlueprintKey } from '@aqar/contracts/hospitality-blueprints';
import { formatAppError } from '@aqar/shared-utils';
import { Alert, Grid } from '@aqar/ui/layout';
import { IconButton } from '@aqar/ui/controls';
import { Button, FormField, Input, Select } from '@aqar/ui/primitives';
import { SectionCard } from '@aqar/ui/workspace';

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
  const [template, setTemplate] = useState('');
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
  return (
    <>
      {error && <Alert tone="error">{error}</Alert>}
      <Grid columns={2}>
        <SectionCard title={copy.features} count={features.length || null}>
          {features.length > 0 && (
            <ul className="crm-stack">
              {features.map((item) => (
                <li key={item.id} className="text-sm" dir="auto">
                  {item.title}
                </li>
              ))}
            </ul>
          )}
          <div className="crm-row" data-align="end" data-space="loose">
            <FormField label={copy.feature} className="min-w-0 flex-1">
              <Input value={feature} onChange={(e) => setFeature(e.target.value)} />
            </FormField>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy || !feature.trim()}
              onClick={() => void run('solution-feature-save', { briefId, title: feature.trim() }).then((ok) => { if (ok) setFeature(''); })}
            >
              {copy.addFeature}
            </Button>
          </div>
        </SectionCard>
        <SectionCard title={copy.title} count={steps.length || null}>
          {!blueprint ? (
            <div className="crm-stack">
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run('solution-blueprint-save', { briefId })}>
                {copy.create}
              </Button>
              <FormField label={locale === 'ar' ? 'قالب ضيافة اختياري' : 'Optional hospitality template'}>
                <Select value={template} onValueChange={setTemplate}>
                  <option value="">{locale === 'ar' ? 'اختر قالبًا' : 'Choose a template'}</option>
                  {Object.entries(HOSPITALITY_BLUEPRINTS).map(([key, item]) =>
                    <option key={key} value={key}>{item.name[locale === 'ar' ? 1 : 0]}</option>)}
                </Select>
              </FormField>
              <Button size="sm" variant="secondary" disabled={busy || !isHospitalityBlueprintKey(template)}
                onClick={() => void run('solution-blueprint-save', { briefId, templateKey: template, locale })}>
                {locale === 'ar' ? 'إنشاء مسودة من القالب' : 'Create draft from template'}
              </Button>
            </div>
          ) : (
            <>
              <ol className="crm-stack">
                {steps.map((step, index) => (
                  <li key={step.id} className="crm-row" data-justify="between" data-wrap="false">
                    <span className="min-w-0 text-sm" dir="auto">
                      {index + 1}. {step.name}
                    </span>
                    <span className="crm-row" data-wrap="false" data-space="tight">
                      <IconButton size="sm" label={`${copy.up}: ${step.name}`} disabled={busy || index === 0} onClick={() => swap(index, -1)}>
                        <ArrowUp className="size-4" aria-hidden="true" />
                      </IconButton>
                      <IconButton size="sm" label={`${copy.down}: ${step.name}`} disabled={busy || index === steps.length - 1} onClick={() => swap(index, 1)}>
                        <ArrowDown className="size-4" aria-hidden="true" />
                      </IconButton>
                    </span>
                  </li>
                ))}
              </ol>
              <div className="crm-row" data-align="end" data-space="loose">
                <FormField label={copy.step} className="min-w-0 flex-1">
                  <Input value={name} onChange={(e) => setName(e.target.value)} />
                </FormField>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy || !name.trim()}
                  onClick={() => void run('solution-blueprint-step-save', { blueprintId: blueprint.id, name: name.trim() }).then((ok) => { if (ok) setName(''); })}
                >
                  {copy.add}
                </Button>
              </div>
            </>
          )}
        </SectionCard>
      </Grid>
    </>
  );
}
