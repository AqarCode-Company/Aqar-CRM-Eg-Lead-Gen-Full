'use client';
import { useCallback, useEffect, useState } from 'react';
import { callApi } from '@aqar/api-client';
import type { Locale } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { Button, FormField, Input, Select } from '@aqar/ui/primitives';

interface Version {
  id: string;
  versionNo: number;
  kind: 'version' | 'alternative';
  label: string;
  snapshot: {
    brief: { title: string; problem: string; proposed_solution: string; scope_included: string; scope_excluded: string };
    requirements: unknown[];
    risks: unknown[];
    features: unknown[];
    steps: unknown[];
  };
}

export function SolutionVersionsPanel({ briefId, locale }: { briefId: string; locale: Locale }) {
  const copy = locale === 'ar'
    ? { title: 'نسخ وبدائل البريف', label: 'اسم النسخة أو البديل', version: 'حفظ نسخة', alternative: 'حفظ بديل', first: 'النسخة الأولى', second: 'النسخة الثانية', compare: 'مقارنة', problem: 'المشكلة', solution: 'الحل', scope: 'النطاق', counts: 'متطلبات / مخاطر / خصائص / خطوات' }
    : { title: 'Brief versions and alternatives', label: 'Version or alternative name', version: 'Save version', alternative: 'Save alternative', first: 'First version', second: 'Second version', compare: 'Compare', problem: 'Problem', solution: 'Solution', scope: 'Scope', counts: 'Requirements / risks / features / steps' };
  const [versions, setVersions] = useState<Version[]>([]);
  const [label, setLabel] = useState('');
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [comparing, setComparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const result = await callApi<{ versions?: Version[] }>('solution-brief-get', { id: briefId });
    setVersions(result.versions ?? []);
  }, [briefId]);
  useEffect(() => {
    let active = true;
    void load().catch((err: unknown) => { if (active) setError(formatAppError(err, locale)); });
    return () => { active = false; };
  }, [load, locale]);
  const capture = async (kind: Version['kind']) => {
    setBusy(true);
    setError(null);
    try {
      await callApi('solution-brief-save', { captureVersion: { briefId, label: label.trim(), kind } });
      await load();
      setLabel('');
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setBusy(false);
    }
  };
  const selected = [versions.find((v) => v.id === first), versions.find((v) => v.id === second)];
  return <section className="crm-foundation-card crm-stack">
    <h2 className="crm-foundation-title">{copy.title}</h2>
    {error && <p role="alert">{error}</p>}
    <FormField label={copy.label}><Input value={label} onChange={(e) => setLabel(e.target.value)} /></FormField>
    <div className="crm-row">
      <Button disabled={busy || !label.trim()} onClick={() => void capture('version')}>{copy.version}</Button>
      <Button disabled={busy || !label.trim()} variant="secondary" onClick={() => void capture('alternative')}>{copy.alternative}</Button>
    </div>
    {versions.length > 1 && <>
      <FormField label={copy.first}><Select value={first} onChange={(e) => { setFirst(e.target.value); setComparing(false); }}>
        <option value="">—</option>{versions.map((v) => <option key={v.id} value={v.id}>v{v.versionNo} · {v.label}</option>)}
      </Select></FormField>
      <FormField label={copy.second}><Select value={second} onChange={(e) => { setSecond(e.target.value); setComparing(false); }}>
        <option value="">—</option>{versions.map((v) => <option key={v.id} value={v.id}>v{v.versionNo} · {v.label}</option>)}
      </Select></FormField>
      <Button disabled={!first || !second || first === second} onClick={() => setComparing(true)}>{copy.compare}</Button>
      {comparing && <div className="crm-grid" data-columns="2">
        {selected.map((v) => v && <article key={v.id} className="crm-stack">
          <h3>{v.label} · v{v.versionNo}</h3>
          <p dir="auto">{v.snapshot.brief.title}</p>
          <p dir="auto">{copy.problem} · {v.snapshot.brief.problem}</p>
          <p dir="auto">{copy.solution} · {v.snapshot.brief.proposed_solution}</p>
          <p dir="auto">{copy.scope} · {v.snapshot.brief.scope_included}</p>
          <p>{copy.counts} · {v.snapshot.requirements.length} / {v.snapshot.risks.length} / {v.snapshot.features.length} / {v.snapshot.steps.length}</p>
        </article>)}
      </div>}
    </>}
  </section>;
}
