'use client';
import { useCallback, useEffect, useState } from 'react';
import { callApi } from '@aqar/api-client';
import { useI18n } from '@aqar/i18n';
import { Button, FormField, Select } from '@aqar/ui/primitives';
import type { WebsiteAddon, WebsitePlan } from '../websites/types';

type Kind = 'product' | 'service' | 'package';
interface Entry { id: string; kind: Kind; sourceId: string; nameAr: string; nameEn: string; priceEgp: number | null }

export function CommercialCatalogPicker({ plans, addons, onPick }: {
  plans: WebsitePlan[];
  addons: WebsiteAddon[];
  onPick: (kind: Kind, sourceId: string) => void;
}) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const [entries, setEntries] = useState<Entry[]>([]);
  const [kind, setKind] = useState<Kind>('package');
  const [source, setSource] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const result = await callApi<{ catalog?: Entry[] }>('commercial-proposals', { includeCatalog: true, limit: 1 });
    setEntries(result.catalog ?? []);
  }, []);
  useEffect(() => { void load().catch(() => setError(true)); }, [load]);
  const save = async () => {
    if (!source) return;
    setBusy(true);
    setError(false);
    try {
      await callApi('commercial-proposal-save', { catalogEntry: { kind, sourceId: source } });
      await load();
      setSource('');
    } catch { setError(true); } finally { setBusy(false); }
  };
  return <section className="crm-foundation-card crm-stack">
    <h2 className="crm-foundation-title">{ar ? 'الكتالوج التجاري' : 'Commercial catalog'}</h2>
    {error && <p role="alert">{ar ? 'تعذر تحميل أو حفظ الكتالوج.' : 'The catalog could not be loaded or saved.'}</p>}
    <FormField label={ar ? 'النوع' : 'Type'}>
      <Select value={kind} onValueChange={(value) => { setKind(value as Kind); setSource(''); }}>
        <option value="package">{ar ? 'باقة' : 'Package'}</option>
        <option value="product">{ar ? 'منتج' : 'Product'}</option>
        <option value="service">{ar ? 'خدمة' : 'Service'}</option>
      </Select>
    </FormField>
    <FormField label={ar ? 'عنصر من قائمة الأسعار المنشورة' : 'Published price item'}>
      <Select value={source} onValueChange={setSource}>
        <option value="">—</option>
        {(kind === 'package' ? plans : addons).map((item) => <option key={item.id} value={item.id}>{ar ? item.nameAr : item.nameEn}</option>)}
      </Select>
    </FormField>
    <Button disabled={busy || !source} onClick={() => void save()}>{ar ? 'إضافة للكتالوج' : 'Add to catalog'}</Button>
    <ul className="crm-stack">{entries.map((entry) => <li key={entry.id}>
      <Button variant="secondary" disabled={entry.priceEgp === null} onClick={() => onPick(entry.kind, entry.sourceId)}>
        {ar ? entry.nameAr : entry.nameEn} · {ar ? 'إضافة للعرض' : 'Use in proposal'}
      </Button>
    </li>)}</ul>
  </section>;
}
