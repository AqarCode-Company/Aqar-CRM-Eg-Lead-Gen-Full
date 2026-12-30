"use client";

import { useState } from 'react';
import { callApi } from '@aqar/api-client';
import { HOSPITALITY_SYSTEMS, isHospitalitySystemKey, type HospitalitySystemKey } from '@aqar/contracts/hospitality-systems';
import type { Locale } from '@aqar/i18n';
import { Button, Checkbox } from '@aqar/ui/primitives';
import { SectionCard } from '@aqar/ui/workspace';
import type { MarketSystem } from './systemsService';

/** The user selects candidates for the currently chosen market before anything is recorded. */
export function HospitalityCandidates({ market, locale, systems, onAdded }: {
  market: string; locale: Locale; systems: MarketSystem[]; onAdded: () => void;
}) {
  const ar = locale === 'ar';
  const [selected, setSelected] = useState<HospitalitySystemKey[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'saved' | 'failed' | null>(null);
  const available = Object.entries(HOSPITALITY_SYSTEMS).filter(([key, item]) =>
    !systems.some((row) => row.code === `hospitality-${key}` || row.nameAr === item.nameAr ||
      row.nameEn.toLowerCase() === item.nameEn.toLowerCase()));

  const save = async () => {
    setBusy(true);
    setResult(null);
    try {
      await callApi('hospitality-systems-add', { market, keys: selected });
      setSelected([]);
      setResult('saved');
      onAdded();
    } catch {
      setResult('failed');
    } finally {
      setBusy(false);
    }
  };

  return <SectionCard title={ar ? 'مقترحات بحث الضيافة' : 'Hospitality research candidates'}
    description={ar ? 'اختر الأنظمة التي تريد دراستها للسوق المحدد. تضاف كمرشحات غير محسومة دون أسعار أو عروض.' :
      'Select systems to investigate for the chosen market. They are added as undecided candidates without prices or offers.'}>
    <fieldset disabled={busy} className="crm-stack">
      <legend className="text-sm">{ar ? 'الأنظمة المقترحة' : 'Suggested systems'}</legend>
      {available.map(([key, item]) => {
        if (!isHospitalitySystemKey(key)) return null;
        const label = ar ? item.nameAr : item.nameEn;
        return <div key={key} className="crm-row" data-wrap="false">
          <Checkbox checked={selected.includes(key)} disabled={busy} aria-label={label} onCheckedChange={(checked) => {
            setSelected((current) => checked ? [...current, key] : current.filter((entry) => entry !== key));
            setResult(null);
          }} />
          <span>{label}</span>
        </div>;
      })}
      <Button size="sm" variant="secondary" disabled={!selected.length || busy} onClick={() => void save()}>
        {ar ? 'إضافة للسوق' : 'Add to market'}
      </Button>
    </fieldset>
    {result && <p role={result === 'failed' ? 'alert' : 'status'}>{result === 'failed'
      ? (ar ? 'تعذرت الإضافة. حاول مجددًا.' : 'Could not add candidates. Try again.')
      : (ar ? 'تم تحديث خريطة السوق.' : 'Market map updated.')}</p>}
  </SectionCard>;
}
