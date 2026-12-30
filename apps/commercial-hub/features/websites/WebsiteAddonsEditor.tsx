import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, FormField, Input, LoadingState, Select, Textarea } from '@aqar/ui/primitives';
import { Alert } from '@aqar/ui/layout';
import { DataCard, RecordItem, RecordList } from '@aqar/ui/workspace';
import { Form } from '@aqar/ui/form';
import { useI18n } from '@aqar/i18n';
import { formatDateTime, formatNumber } from '@aqar/ui/formatting';
import { callApi } from '@aqar/api-client';
import { useAuth } from '@aqar/auth';
import type { EditableWebsiteAddon, WebsiteAddonChange, WebsiteAddonFields } from '@aqar/contracts/website-pricing';
import { addonPriceRange, addonUnitSuffix } from './websitesData';

const copyFor = {
  ar: {
    denied: 'شاشة التعديل متاحة بس لمسؤولي أسعار الموقع.',
    error: 'ملناش وصول للأسعار دلوقتي. جرّب تاني.',
    retry: 'جرّب تاني',
    historyError: 'تعذّر تحميل السجل.',
    nameAr: 'الاسم بالعربي',
    nameEn: 'الاسم بالإنجليزي',
    priceEgp: 'السعر (EGP)',
    includesAr: 'بتشمل إيه بالعربي',
    includesEn: 'بتشمل إيه بالإنجليزي',
    floor: 'أقل سعر',
    range: 'نطاق الكيت',
    loading: 'جاري تحميل الإضافات',
    quoted: 'حسب عرض السعر',
    edit: 'تعديل',
    close: 'إغلاق',
    save: 'احفظ وانشر',
    blank: 'سيب السعر فاضي لو بيتحدد في عرض السعر. اكتب بند واحد في كل سطر.',
    success: 'الإضافة محفوظة.',
    invalid: 'راجع الحقول والسعر والحد الأدنى.',
    conflict: 'في نسخة أحدث للإضافة. انسخ تعديلاتك قبل تحميل النسخة المنشورة.',
    history: 'سجل التغييرات',
    none: 'مفيش تغييرات لسه.',
    before: 'قبل',
    after: 'بعد',
    more: 'اعرض تغييرات أقدم',
    intro: 'عدّل الإضافات المنشورة. وحدة التسعير من كيت التسليم وبتفضل ثابتة.',
  },
  en: {
    denied: 'Only website pricing admins can edit add-ons.',
    error: 'Add-on pricing is temporarily unavailable.',
    retry: 'Try again',
    historyError: 'Could not load change history.',
    nameAr: 'Arabic name',
    nameEn: 'English name',
    priceEgp: 'Price (EGP)',
    includesAr: 'Included in Arabic',
    includesEn: 'Included in English',
    floor: 'Price floor',
    range: 'Kit range',
    loading: 'Loading add-ons',
    quoted: 'Quoted separately',
    edit: 'Edit',
    close: 'Close',
    save: 'Save and publish',
    blank: 'Leave the price blank if it is quoted separately. Enter one item per line.',
    success: 'Add-on saved.',
    invalid: 'Check the fields, prices and price floor.',
    conflict: 'A newer version was saved. Copy your edits before reloading the published version.',
    history: 'Change history',
    none: 'No changes yet.',
    before: 'Before',
    after: 'After',
    more: 'Show older changes',
    intro: 'Edit the public add-ons. Their billing units are fixed by the delivery kit.',
  },
};

const fields = ['nameAr', 'nameEn', 'priceEgp', 'includesAr', 'includesEn'] as const;
type Field = (typeof fields)[number];
type Draft = Record<Field, string>;
type History = { changes: WebsiteAddonChange[]; nextBeforeVersion: number | null };
const toDraft = (values: WebsiteAddonFields): Draft => ({
  ...values,
  priceEgp: values.priceEgp?.toString() ?? '',
  includesAr: values.includesAr.join('\n'),
  includesEn: values.includesEn.join('\n'),
});
const lines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
const statusOf = (error: unknown) =>
  typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined;

export function AddonForm({
  addon,
  catalog = [],
  timezone,
  saved,
  reload,
}: {
  addon: EditableWebsiteAddon;
  catalog?: EditableWebsiteAddon[];
  timezone: string;
  saved: (data: EditableWebsiteAddon) => void;
  reload: () => void;
}) {
  const { locale } = useI18n();
  const copy = copyFor[locale];
  const [draft, setDraft] = useState(() => toDraft(addon));
  const [rules, setRules] = useState(() => ({ requiresIds: addon.requiresIds ?? [], excludesIds: addon.excludesIds ?? [] }));
  const [draftVersion, setDraftVersion] = useState(addon.version);
  const [history, setHistory] = useState<History | null>(null);
  const [busy, setBusy] = useState(false);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [historyAttempt, setHistoryAttempt] = useState(0);
  const historyGeneration = useRef(0);
  const [status, setStatus] = useState<'success' | 'conflict' | 'invalid' | 'denied' | 'error' | null>(null);
  const suffix = addonUnitSuffix(addon.unit, locale);
  const draftIsCurrent = draftVersion === addon.version;
  const dirty = fields.some((field) => toDraft(addon)[field] !== draft[field]) ||
    JSON.stringify([...rules.requiresIds].sort()) !== JSON.stringify([...(addon.requiresIds ?? [])].sort()) ||
    JSON.stringify([...rules.excludesIds].sort()) !== JSON.stringify([...(addon.excludesIds ?? [])].sort());

  // The same rule as the plan form: a save that landed while this form was open brings a newer row
  // with it, and keeping a draft built from the older one would republish it under the current
  // version, because the request carries the version it read and the draft's own figures.
  useEffect(() => {
    if (addon.version === draftVersion) return;
    setDraftVersion(addon.version);
    setDraft(toDraft(addon));
    setRules({ requiresIds: addon.requiresIds ?? [], excludesIds: addon.excludesIds ?? [] });
    setStatus(null);
  }, [addon, draftVersion]);

  useEffect(() => {
    const generation = ++historyGeneration.current;
    const controller = new AbortController();
    setHistory(null);
    setHistoryBusy(false);
    setHistoryError(false);
    void callApi<History>('website-addons-history', { id: addon.id }, controller.signal)
      .then((payload) => {
        if (!controller.signal.aborted && generation === historyGeneration.current) setHistory(payload);
      })
      .catch(() => {
        if (!controller.signal.aborted && generation === historyGeneration.current) setHistoryError(true);
      });
    return () => {
      controller.abort();
      if (historyGeneration.current === generation) historyGeneration.current += 1;
    };
  }, [addon.id, addon.version, historyAttempt]);
  const loadOlder = async () => {
    if (!history?.nextBeforeVersion || historyBusy) return;
    const generation = historyGeneration.current;
    const beforeVersion = history.nextBeforeVersion;
    setHistoryBusy(true);
    try {
      const page = await callApi<History>('website-addons-history', { id: addon.id, beforeVersion });
      setHistory((previous) =>
        generation === historyGeneration.current
          ? { ...page, changes: [...(previous?.changes ?? []), ...page.changes] }
          : previous,
      );
      if (generation === historyGeneration.current) setHistoryError(false);
    } catch {
      if (generation === historyGeneration.current) setHistoryError(true);
    } finally {
      if (generation === historyGeneration.current) setHistoryBusy(false);
    }
  };
  const change = (field: Field, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
    if (status !== 'conflict') setStatus(null);
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    // Never pair values from an older draft with the current row version. The effect below
    // rebases the form after a row update; until then, keep submission blocked.
    if (!dirty || busy || status === 'conflict' || draftVersion !== addon.version) return;
    const priceEgp = draft.priceEgp.trim() === '' ? null : Number(draft.priceEgp);
    if (priceEgp !== null && (!Number.isInteger(priceEgp) || priceEgp < (addon.floorEgp ?? 1))) {
      setStatus('invalid');
      return;
    }
    setBusy(true);
    try {
      const { addon: item } = await callApi<{ addon: EditableWebsiteAddon }>('website-addons-save', {
        id: addon.id,
        version: draftVersion,
        nameAr: draft.nameAr,
        nameEn: draft.nameEn,
        priceEgp,
        includesAr: lines(draft.includesAr),
        includesEn: lines(draft.includesEn),
        ...rules,
      });
      saved(item);
      setDraft(toDraft(item));
      setRules({ requiresIds: item.requiresIds ?? [], excludesIds: item.excludesIds ?? [] });
      setDraftVersion(item.version);
      setStatus('success');
    } catch (error) {
      const status = statusOf(error);
      setStatus(status === 409 ? 'conflict' : status === 400 ? 'invalid' : status === 403 ? 'denied' : 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="crm-grid-2 border-t border-[var(--border)] pt-[var(--space-4)]">
      <Form onSubmit={(event) => void save(event)} className="space-y-[var(--space-3)]">
        {(['nameAr', 'nameEn'] as const).map((field) => (
          <FormField key={field} label={copy[field]} required>
            <Input
              dir={field === 'nameAr' ? 'rtl' : 'ltr'}
              required
              disabled={busy}
              maxLength={120}
              value={draft[field]}
              onChange={(event) => change(field, event.target.value)}
            />
          </FormField>
        ))}
        <FormField label={`${copy.priceEgp} ${suffix}`}>
          <Input
            type="number"
            dir="ltr"
            min={addon.floorEgp ?? 1}
            max={100000000}
            step={1}
            disabled={busy}
            value={draft.priceEgp}
            onChange={(event) => change('priceEgp', event.target.value)}
          />
        </FormField>
        {addon.floorEgp !== null && (
          <p className="text-xs text-[var(--muted-foreground)]">
            {copy.floor}: <bdi>{formatNumber(addon.floorEgp)} EGP</bdi> {suffix}
          </p>
        )}
        {(['includesAr', 'includesEn'] as const).map((field) => (
          <FormField key={field} label={copy[field]}>
            <Textarea
              dir={field === 'includesAr' ? 'rtl' : 'ltr'}
              rows={5}
              disabled={busy}
              value={draft[field]}
              onChange={(event) => change(field, event.target.value)}
            />
          </FormField>
        ))}
        {(['requiresIds', 'excludesIds'] as const).map(kind => (
          <fieldset key={kind} disabled={busy} className="crm-stack">
            <legend className="text-sm font-semibold">
              {kind === 'requiresIds' ? locale === 'ar' ? 'إضافات مطلوبة معها' : 'Required add-ons'
                : locale === 'ar' ? 'إضافات لا تجتمع معها' : 'Excluded add-ons'}
            </legend>
            <FormField label={locale === 'ar' ? 'أضف إضافة' : 'Add an add-on'}>
              <Select value="" disabled={busy} onValueChange={id => {
                if (!id) return;
                setRules(previous => ({ ...previous, [kind]: [...previous[kind], id] }));
                if (status !== 'conflict') setStatus(null);
              }}>
                <option value="">—</option>
                {catalog.filter(item => item.id !== addon.id && !rules.requiresIds.includes(item.id) && !rules.excludesIds.includes(item.id))
                  .map(item => <option key={item.id} value={item.id}>{locale === 'ar' ? item.nameAr : item.nameEn}</option>)}
              </Select>
            </FormField>
            {rules[kind].map(id => {
              const item = catalog.find(entry => entry.id === id);
              const name = item ? locale === 'ar' ? item.nameAr : item.nameEn : id;
              return <div key={id} className="crm-row" data-justify="between">
                <span>{name}</span>
                <Button type="button" size="sm" variant="outline" disabled={busy}
                  aria-label={`${locale === 'ar' ? 'إزالة' : 'Remove'} ${name}`}
                  onClick={() => {
                    setRules(previous => ({ ...previous, [kind]: previous[kind].filter(value => value !== id) }));
                    if (status !== 'conflict') setStatus(null);
                  }}>{locale === 'ar' ? 'إزالة' : 'Remove'}</Button>
              </div>;
            })}
          </fieldset>
        ))}
        <p className="text-xs text-[var(--muted-foreground)]">{copy.blank}</p>
        <Button type="submit" disabled={!dirty || !draftIsCurrent || status === 'conflict'} loading={busy}>
          {copy.save}
        </Button>
        {status && (
          <p role={status === 'success' ? 'status' : 'alert'} className="text-sm">
            {copy[status]}
          </p>
        )}
        {status === 'conflict' && (
          <Button type="button" variant="outline" onClick={reload}>
            {copy.retry}
          </Button>
        )}
      </Form>
      <section className="crm-stack" aria-label={copy.history}>
        <h3 className="text-sm font-semibold">{copy.history}</h3>
        {historyError && (
          <div role="alert" className="flex flex-wrap items-center gap-[var(--space-2)] text-sm">
            <span>{copy.historyError}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setHistoryAttempt((attempt) => attempt + 1)}
            >
              {copy.retry}
            </Button>
          </div>
        )}
        {!history && !historyError && <LoadingState rows={2} />}
        {history?.changes.length === 0 && <p className="text-sm text-[var(--muted-foreground)]">{copy.none}</p>}
        {history?.changes.map((entry) => {
          const before = toDraft(entry.before);
          const after = toDraft(entry.after);
          return (
            <details
              key={entry.version}
              className="rounded-[var(--radius)] border border-[var(--border)] p-[var(--space-2)] text-sm"
            >
              <summary className="cursor-pointer break-words">
                <time dateTime={entry.changedAt}>{formatDateTime(new Date(entry.changedAt), locale, timezone)}</time>
                {' · '}
                <bdi>{entry.actorEmail || entry.actorUid}</bdi>
              </summary>
              {fields
                .filter((field) => before[field] !== after[field])
                .map((field) => (
                  <dl
                    key={field}
                    className="mt-[var(--space-2)] rounded-[var(--radius)] bg-[var(--surface-muted)] p-[var(--space-2)]"
                  >
                    <dt className="font-semibold">{copy[field]}</dt>
                    <dd className="crm-grid-2">
                      <div>
                        {copy.before}
                        <p dir="auto" className="whitespace-pre-wrap break-words">
                          {before[field] || (field === 'priceEgp' ? copy.quoted : '')}
                        </p>
                      </div>
                      <div>
                        {copy.after}
                        <p dir="auto" className="whitespace-pre-wrap break-words">
                          {after[field] || (field === 'priceEgp' ? copy.quoted : '')}
                        </p>
                      </div>
                    </dd>
                  </dl>
                ))}
              {(['requiresIds', 'excludesIds'] as const).filter(field =>
                JSON.stringify(entry.before[field] ?? []) !== JSON.stringify(entry.after[field] ?? []),
              ).map(field => <dl key={field} className="mt-[var(--space-2)] rounded-[var(--radius)] bg-[var(--surface-muted)] p-[var(--space-2)]">
                <dt className="font-semibold">{field === 'requiresIds'
                  ? locale === 'ar' ? 'إضافات مطلوبة' : 'Required add-ons'
                  : locale === 'ar' ? 'إضافات مستبعدة' : 'Excluded add-ons'}</dt>
                <dd className="crm-grid-2">
                  <span>{copy.before} · {(entry.before[field] ?? []).join(', ') || '—'}</span>
                  <span>{copy.after} · {(entry.after[field] ?? []).join(', ') || '—'}</span>
                </dd>
              </dl>)}
            </details>
          );
        })}
        {history?.nextBeforeVersion && (
          <Button type="button" variant="outline" size="sm" loading={historyBusy} onClick={() => void loadOlder()}>
            {copy.more}
          </Button>
        )}
      </section>
    </div>
  );
}

export function WebsiteAddonsEditor({ timezone }: { timezone: string }) {
  const { locale } = useI18n();
  const { user } = useAuth();
  const copy = copyFor[locale];
  const [addons, setAddons] = useState<EditableWebsiteAddon[] | null>(null);
  const [addonsOwnerUid, setAddonsOwnerUid] = useState<string | null>(null);
  const activeUid = useRef<string | null>(user?.uid ?? null);
  activeUid.current = user?.uid ?? null;
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<'denied' | 'error' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const reload = () => {
    setError(null);
    setAddons(null);
    setAddonsOwnerUid(null);
    setAttempt((counter) => counter + 1);
  };
  useEffect(() => {
    const requestUid = user?.uid ?? null;
    const controller = new AbortController();
    // A render is allowed to show this catalogue only when it was loaded for the active identity.
    setAddons(null);
    setAddonsOwnerUid(null);
    setOpen(null);
    setError(null);
    if (!requestUid) return () => controller.abort();
    void callApi<{ addons: EditableWebsiteAddon[] }>('website-addons-admin', {}, controller.signal)
      .then(({ addons }) => {
        if (!controller.signal.aborted && activeUid.current === requestUid) {
          setAddons(addons);
          setAddonsOwnerUid(requestUid);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted && activeUid.current === requestUid) {
          setAddonsOwnerUid(requestUid);
          setError(statusOf(err) === 403 ? 'denied' : 'error');
        }
      });
    return () => controller.abort();
  }, [attempt, user?.uid]);
  if (addonsOwnerUid !== (user?.uid ?? null))
    return (
      <div role="status" aria-label={copy.loading}>
        <LoadingState rows={5} />
      </div>
    );
  if (error) {
    return (
      <Alert
        tone="error"
        actions={
          error !== 'denied' && (
            <Button size="sm" variant="outline" onClick={reload}>
              {copy.retry}
            </Button>
          )
        }
      >
        {copy[error]}
      </Alert>
    );
  }
  if (!addons)
    return (
      <div role="status" aria-label={copy.loading}>
        <LoadingState rows={5} />
      </div>
    );
  return (
    <DataCard
      title={locale === 'ar' ? 'الإضافات المنشورة' : 'Published add-ons'}
      count={addons.length}
      description={copy.intro}
    >
      <RecordList>
        {addons.map((addon) => {
          const suffix = addonUnitSuffix(addon.unit, locale);
          const range = addonPriceRange({ price_low: addon.floorEgp, price_high: addon.highEgp });
          const active = open === addon.id;
          const name = locale === 'ar' ? addon.nameAr : addon.nameEn;
          return (
            <RecordItem
              key={addon.id}
              selected={active}
              title={name}
              detail={
                range.low !== null &&
                range.high !== null && (
                  <>
                    {copy.range}:{' '}
                    <bdi>
                      {formatNumber(range.low)}–{formatNumber(range.high)} EGP
                    </bdi>{' '}
                    {suffix}
                  </>
                )
              }
              status={
                <span className="text-sm">
                  {addon.priceEgp === null ? (
                    copy.quoted
                  ) : (
                    <>
                      <bdi>{formatNumber(addon.priceEgp)} EGP</bdi> {suffix}
                    </>
                  )}
                </span>
              }
              actions={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-expanded={active}
                  aria-label={`${active ? copy.close : copy.edit}: ${name}`}
                  onClick={() => setOpen(active ? null : addon.id)}
                >
                  {active ? copy.close : copy.edit}
                </Button>
              }
            >
              {active && (
                <AddonForm
                  addon={addon}
                  catalog={addons}
                  timezone={timezone}
                  reload={reload}
                  saved={(saved) => {
                    if (activeUid.current === (user?.uid ?? null))
                      setAddons((all) => all?.map((item) => (item.id === saved.id ? saved : item)) ?? null);
                  }}
                />
              )}
            </RecordItem>
          );
        })}
      </RecordList>
    </DataCard>
  );
}
