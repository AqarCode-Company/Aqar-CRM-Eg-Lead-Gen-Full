'use client';
import { useCallback, useEffect, useState } from 'react';
import { callApi } from '@aqar/api-client';
import { useI18n } from '@aqar/i18n';
import { Button, FormField, Select } from '@aqar/ui/primitives';
import type { WebsiteAddon, WebsitePlan } from '@aqar/contracts/website-pricing';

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
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [busy, setBusy] = useState(false);
  // The catalogue rides on a one-row proposal read on purpose: it is fetched by its own statement
  // server-side, so a limit of 1 proves the catalog does not depend on the proposal page's paging.
  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const result = await callApi<{ catalog?: Entry[] }>('commercial-proposals', { includeCatalog: true, limit: 1 });
      setEntries(result.catalog ?? []);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const save = async () => {
    if (!source) return;
    setBusy(true);
    setSaveError(false);
    try {
      await callApi('commercial-proposal-save', { catalogEntry: { kind, sourceId: source } });
      await load();
      setSource('');
    } catch { setSaveError(true); } finally { setBusy(false); }
  };
  const options = kind === 'package' ? plans : addons;
  return <section className="crm-foundation-card crm-stack" aria-busy={loading}>
    <h2 className="crm-foundation-title">{ar ? 'الكتالوج التجاري' : 'Commercial catalog'}</h2>
    {loadError && <p role="alert">{ar ? 'تعذر تحميل الكتالوج.' : 'The catalog could not be loaded.'}</p>}
    {saveError && <p role="alert">{ar ? 'تعذر حفظ عنصر الكتالوج.' : 'The catalog entry could not be saved.'}</p>}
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
        {options.map((item) => <option key={item.id} value={item.id}>{ar ? item.nameAr : item.nameEn}</option>)}
      </Select>
    </FormField>
    <Button disabled={busy || !source} onClick={() => void save()}>{ar ? 'إضافة للكتالوج' : 'Add to catalog'}</Button>
    {!loading && !loadError && entries.length === 0 && <p className="text-xs text-[var(--muted-foreground)]">{ar ? 'لا توجد عناصر في الكتالوج بعد.' : 'No catalog entries yet.'}</p>}
    <ul className="crm-stack">{entries.map((entry) => <li key={entry.id}>
      <Button variant="secondary" disabled={entry.priceEgp === null} onClick={() => onPick(entry.kind, entry.sourceId)}>
        {ar ? entry.nameAr : entry.nameEn} · {ar ? 'إضافة للعرض' : 'Use in proposal'}
      </Button>
    </li>)}</ul>
  </section>;
}
