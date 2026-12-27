import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUpRight, History, Puzzle, Tags } from 'lucide-react';
import { Form } from '@aqar/ui/form';
import { Button, FormField, Input, LoadingState, Textarea } from '@aqar/ui/primitives';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { Alert, Page } from '@aqar/ui/layout';
import { TabNav } from '@aqar/ui/tab-nav';
import { SectionCard, SplitLayout, SummaryCard, SummaryGrid } from '@aqar/ui/workspace';
import { formatDateTime, formatNumber } from '@aqar/ui/formatting';
import { callApi } from '@aqar/api-client';
import { WebsiteAddonsEditor } from './WebsiteAddonsEditor';
import type {
  EditableWebsitePlan,
  WebsitePlanFields,
  WebsitePlanId,
  WebsitePricingChange,
} from '@aqar/contracts/website-pricing';

const words = {
  en: {
    tour: 'Edit website pricing',
    select: 'Pick a plan',
    nameEn: 'English name',
    nameAr: 'Arabic name',
    priceEgp: 'Price (EGP)',
    deliveryDays: 'Delivery (business days)',
    includesEn: 'Included in English',
    includesAr: 'Included in Arabic',
    hint: 'One item per line, up to 12 per language.',
    save: 'Save and publish',
    saved: 'Saved to the public price list.',
    unchanged: 'No changes to publish.',
    history: 'Change history',
    none: 'No changes since the catalogue was set up.',
    more: 'Show older changes',
    before: 'Before',
    after: 'After',
    unavailable: 'Pricing is temporarily unavailable. Try again.',
    retry: 'Try again',
    denied: 'Only website pricing admins can open this editor.',
    invalid: 'Check both names, the price, delivery days and both included lists.',
    conflict: 'Someone saved a newer version. Reload before editing again. Your current draft is still below.',
    reload: 'Reload published plan',
    loading: 'Loading website pricing',
  },
  ar: {
    tour: 'تعديل أسعار الموقع',
    select: 'اختار باقة',
    nameEn: 'الاسم بالإنجليزي',
    nameAr: 'الاسم بالعربي',
    priceEgp: 'السعر (جنيه مصري)',
    deliveryDays: 'مدة التسليم (أيام عمل)',
    includesEn: 'الباقة بتشمل إيه بالإنجليزي',
    includesAr: 'الباقة بتشمل إيه بالعربي',
    hint: 'بند واحد في كل سطر، لحد 12 بند لكل لغة.',
    save: 'احفظ وانشر',
    saved: 'اتحفظ في أسعار الموقع.',
    unchanged: 'مفيش تغييرات تتنشر.',
    history: 'سجل التغييرات',
    none: 'مفيش تغييرات من وقت إعداد الباقات.',
    more: 'اعرض التغييرات الأقدم',
    before: 'قبل',
    after: 'بعد',
    unavailable: 'الأسعار مش متاحة مؤقتًا. جرّب تاني.',
    retry: 'جرّب تاني',
    denied: 'شاشة التعديل متاحة بس لمسؤولي أسعار الموقع.',
    invalid: 'راجع الاسمين والسعر وأيام التسليم وقايمة البنود باللغتين.',
    conflict: 'في نسخة أحدث من الباقة. حمّل آخر نسخة قبل ما تعدّل تاني. تعديلاتك لسه موجودة تحت.',
    reload: 'حمّل الباقة المنشورة',
    loading: 'جاري تحميل أسعار الموقع',
  },
};

export function WebsitePricingLink() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const [permittedUid, setPermittedUid] = useState<string | null>(null);
  const uid = user?.uid;
  useEffect(() => {
    if (!uid) return;
    const controller = new AbortController();
    void callApi<{ permitted: boolean }>('website-pricing-access', {}, controller.signal)
      .then(({ permitted }) => {
        if (!controller.signal.aborted) setPermittedUid(permitted ? uid : null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setPermittedUid(null);
      });
    return () => controller.abort();
  }, [uid]);
  if (!uid || uid !== permittedUid) return null;
  return (
    <a className="crm-tile" href="/websites/pricing">
      {words[locale].tour} <ArrowUpRight aria-hidden="true" />
    </a>
  );
}

const editableFields = ['nameEn', 'nameAr', 'priceEgp', 'deliveryDays', 'includesEn', 'includesAr'] as const;
const textFields = ['nameAr', 'nameEn'] as const;
const numberFields = { priceEgp: 100000000, deliveryDays: 365 } as const;
const listFields = ['includesAr', 'includesEn'] as const;

type Draft = Record<keyof WebsitePlanFields, string>;
function toDraft(plan: WebsitePlanFields): Draft {
  return {
    nameEn: plan.nameEn,
    nameAr: plan.nameAr,
    priceEgp: String(plan.priceEgp),
    deliveryDays: String(plan.deliveryDays),
    includesEn: plan.includesEn.join('\n'),
    includesAr: plan.includesAr.join('\n'),
  };
}
const splitLines = (value: string) =>
  value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
const statusOf = (error: unknown) =>
  typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined;
type HistoryPage = { changes: WebsitePricingChange[]; nextBeforeVersion: number | null };

function PricingHistory({ id, version, timezone }: { id: WebsitePlanId; version: number; timezone: string }) {
  const { locale } = useI18n();
  const copy = words[locale];
  const [history, setHistory] = useState<HistoryPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const historyGeneration = useRef(0);
  useEffect(() => {
    const generation = ++historyGeneration.current;
    const controller = new AbortController();
    setHistory(null);
    setFailed(false);
    setBusy(false);
    void callApi<HistoryPage>('website-pricing-history', { id }, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted && generation === historyGeneration.current) setHistory(page);
      })
      .catch(() => {
        if (!controller.signal.aborted && generation === historyGeneration.current) setFailed(true);
      });
    return () => {
      controller.abort();
      if (historyGeneration.current === generation) historyGeneration.current += 1;
    };
  }, [id, retry, version]);
  const older = async () => {
    if (!history?.nextBeforeVersion || busy) return;
    const generation = historyGeneration.current;
    const beforeVersion = history.nextBeforeVersion;
    setBusy(true);
    try {
      const page = await callApi<HistoryPage>('website-pricing-history', { id, beforeVersion });
      setHistory((current) =>
        generation === historyGeneration.current
          ? current
            ? { ...page, changes: [...current.changes, ...page.changes] }
            : page
          : current,
      );
      if (generation === historyGeneration.current) setFailed(false);
    } catch {
      if (generation === historyGeneration.current) setFailed(true);
    } finally {
      if (generation === historyGeneration.current) setBusy(false);
    }
  };

  return (
    <SectionCard icon={History} title={copy.history}>
      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-[var(--space-2)] text-sm">
          <span>{copy.unavailable}</span>
          <Button size="sm" variant="outline" onClick={() => setRetry((n) => n + 1)}>
            {copy.retry}
          </Button>
        </div>
      )}
      {!failed && !history && (
        <div aria-label={copy.loading} role="status">
          <LoadingState rows={2} />
        </div>
      )}
      {!failed && history?.changes.length === 0 && (
        <p className="text-sm text-[var(--muted-foreground)]">{copy.none}</p>
      )}
      {history?.changes.length ? (
        <ol className="crm-stack">
          {history.changes.map((change) => {
            const before = toDraft(change.before);
            const after = toDraft(change.after);
            const fields = editableFields.filter((field) => before[field] !== after[field]);
            return (
              <li key={change.version}>
                <details className="rounded-[var(--radius)] border border-[var(--border)] p-[var(--space-3)]">
                  <summary className="cursor-pointer break-words text-sm font-medium">
                    <time dateTime={change.changedAt}>
                      {formatDateTime(new Date(change.changedAt), locale, timezone)}
                    </time>
                    {' · '}
                    <bdi>{change.actorEmail || change.actorUid}</bdi>
                    {' · '}
                    {fields.map((field) => copy[field]).join(locale === 'ar' ? '، ' : ', ')}
                  </summary>
                  <dl className="mt-[var(--space-3)] space-y-[var(--space-3)] text-sm">
                    {fields.map((field) => (
                      <div
                        key={field}
                        className="grid gap-[var(--space-1)] rounded-[var(--radius)] bg-[var(--surface-muted)] p-[var(--space-2)]"
                      >
                        <dt className="font-semibold">{copy[field]}</dt>
                        <dd className="crm-grid-2 min-w-0">
                          <div className="min-w-0">
                            <div className="text-xs text-[var(--muted-foreground)]">{copy.before}</div>
                            <div dir="auto" className="whitespace-pre-line break-words">
                              {before[field]}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs text-[var(--muted-foreground)]">{copy.after}</div>
                            <div dir="auto" className="whitespace-pre-line break-words">
                              {after[field]}
                            </div>
                          </div>
                        </dd>
                      </div>
                    ))}
                  </dl>
                </details>
              </li>
            );
          })}
        </ol>
      ) : null}
      {!!history?.nextBeforeVersion && (
        <Button type="button" size="sm" variant="outline" loading={busy} onClick={() => void older()}>
          {copy.more}
        </Button>
      )}
    </SectionCard>
  );
}

export function PlanForm({
  plan,
  update,
  reload,
  timezone,
}: {
  plan: EditableWebsitePlan;
  update: (plan: EditableWebsitePlan) => void;
  reload: () => void;
  timezone: string;
}) {
  const { locale } = useI18n();
  const copy = words[locale];
  const [draft, setDraft] = useState(() => toDraft(plan));
  const [draftVersion, setDraftVersion] = useState(plan.version);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<
    'saved' | 'unchanged' | 'invalid' | 'denied' | 'conflict' | 'unavailable' | null
  >(null);
  // A save that landed while this form was replaced brings a newer row with it. Adopting that row is the
  // only safe move: keeping a draft built from the older one would let a name-only save republish the old
  // price under the new version, because the request carries the version and the draft's own figures.
  useEffect(() => {
    if (plan.version === draftVersion) return;
    setDraftVersion(plan.version);
    setDraft(toDraft(plan));
    setStatus(null);
  }, [plan, draftVersion]);

  const original = toDraft(plan);
  const dirty = editableFields.some((field) => original[field] !== draft[field]);
  const setField = (field: keyof Draft, value: string) => {
    if (status !== 'conflict') setStatus(null);
    setDraft((old) => ({ ...old, [field]: value }));
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!dirty || busy || status === 'conflict') return;
    setBusy(true);
    setStatus(null);
    try {
      const result = await callApi<{ plan: EditableWebsitePlan; changed: boolean }>('website-pricing-save', {
        id: plan.id,
        version: plan.version,
        nameEn: draft.nameEn,
        nameAr: draft.nameAr,
        priceEgp: Number(draft.priceEgp),
        deliveryDays: Number(draft.deliveryDays),
        includesEn: splitLines(draft.includesEn),
        includesAr: splitLines(draft.includesAr),
      });
      update(result.plan);
      setDraft(toDraft(result.plan));
      setDraftVersion(result.plan.version);
      setStatus(result.changed ? 'saved' : 'unchanged');
    } catch (error) {
      const status = statusOf(error);
      setStatus(status === 409 ? 'conflict' : status === 400 ? 'invalid' : status === 403 ? 'denied' : 'unavailable');
    } finally {
      setBusy(false);
    }
  };
  const success = status === 'saved' || status === 'unchanged';

  return (
    <SplitLayout
      main={
        <SectionCard title={<bdi>{locale === 'ar' ? plan.nameAr : plan.nameEn}</bdi>}>
          <Form className="space-y-[var(--space-4)]" onSubmit={(event) => void save(event)}>
            <fieldset disabled={busy} className="crm-grid-2 min-w-0">
              {textFields.map((field) => (
                <FormField key={field} label={copy[field]} required>
                  <Input
                    required
                    maxLength={120}
                    dir={field === 'nameAr' ? 'rtl' : 'ltr'}
                    value={draft[field]}
                    onChange={(event) => setField(field, event.target.value)}
                  />
                </FormField>
              ))}
              {(Object.keys(numberFields) as Array<keyof typeof numberFields>).map((field) => (
                <FormField key={field} label={copy[field]} required>
                  <Input
                    required
                    type="number"
                    dir="ltr"
                    min={1}
                    step={1}
                    max={numberFields[field]}
                    value={draft[field]}
                    onChange={(event) => setField(field, event.target.value)}
                  />
                </FormField>
              ))}
              {listFields.map((field) => (
                <FormField key={field} label={copy[field]} required>
                  <Textarea
                    required
                    rows={9}
                    dir={field === 'includesAr' ? 'rtl' : 'ltr'}
                    value={draft[field]}
                    onChange={(event) => setField(field, event.target.value)}
                    aria-describedby="website-pricing-list-hint"
                  />
                </FormField>
              ))}
            </fieldset>
            <p id="website-pricing-list-hint" className="text-xs text-[var(--muted-foreground)]">
              {copy.hint}
            </p>
            <div className="flex flex-wrap items-center gap-[var(--space-3)]">
              <Button type="submit" loading={busy} disabled={!dirty || status === 'conflict' || status === 'denied'}>
                {copy.save}
              </Button>
              {status && (
                <p
                  role={success ? 'status' : 'alert'}
                  className={success ? 'text-sm' : 'text-sm text-[var(--error-text)]'}
                >
                  {copy[status]}
                </p>
              )}
              {status === 'conflict' && (
                <Button type="button" variant="outline" onClick={reload}>
                  {copy.reload}
                </Button>
              )}
            </div>
          </Form>
        </SectionCard>
      }
      aside={
        <PricingHistory key={`${plan.id}:${plan.version}`} id={plan.id} version={plan.version} timezone={timezone} />
      }
    />
  );
}

export function WebsitePricing({ timezone }: { timezone: string }) {
  const { locale, t } = useI18n();
  const { user } = useAuth();
  const copy = words[locale];
  const [tab, setTab] = useState<'plans' | 'addons'>('plans');
  const [plans, setPlans] = useState<EditableWebsitePlan[] | null>(null);
  const [plansOwnerUid, setPlansOwnerUid] = useState<string | null>(null);
  const activeUid = useRef<string | null>(user?.uid ?? null);
  activeUid.current = user?.uid ?? null;
  const [status, setStatus] = useState<'denied' | 'unavailable' | null>(null);
  const [selected, setSelected] = useState<WebsitePlanId>('design');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const requestUid = user?.uid ?? null;
    const controller = new AbortController();
    // Never render a catalogue until it has been loaded for the identity currently on screen.
    setPlans(null);
    setPlansOwnerUid(null);
    setStatus(null);
    if (!requestUid) return () => controller.abort();
    void callApi<{ plans: EditableWebsitePlan[] }>('website-pricing-admin', {}, controller.signal)
      .then(({ plans }) => {
        if (!controller.signal.aborted && activeUid.current === requestUid) {
          setPlans(plans);
          setPlansOwnerUid(requestUid);
          setStatus(null);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted && activeUid.current === requestUid) {
          setPlansOwnerUid(requestUid);
          setStatus(statusOf(error) === 403 ? 'denied' : 'unavailable');
        }
      });
    return () => controller.abort();
  }, [reload, user?.uid]);
  const plan = plans?.find(({ id }) => id === selected);
  const refresh = () => {
    setPlans(null);
    setPlansOwnerUid(null);
    setStatus(null);
    setReload((n) => n + 1);
  };

  const mine = plansOwnerUid === (user?.uid ?? null);
  return (
    <Page
      back={{ label: t('websites.pricing.back'), href: '/websites' }}
      title={t('websites.pricing.title')}
      subtitle={t('websites.pricing.intro')}
    >
      <TabNav
        tabs={[
          { id: 'plans', label: locale === 'ar' ? 'الباقات' : 'Plans', icon: Tags },
          { id: 'addons', label: locale === 'ar' ? 'الإضافات' : 'Add-ons', icon: Puzzle },
        ]}
        activeTab={tab}
        onChange={(id) => setTab(id as 'plans' | 'addons')}
        ariaLabel={t('websites.pricing.title')}
      />
      {tab === 'addons' ? (
        <WebsiteAddonsEditor timezone={timezone} />
      ) : mine && status ? (
        <Alert
          tone="error"
          actions={
            status !== 'denied' && (
              <Button type="button" size="sm" variant="outline" onClick={refresh}>
                {copy.retry}
              </Button>
            )
          }
        >
          {copy[status]}
        </Alert>
      ) : mine && plans && plan ? (
        <>
          <SummaryGrid label={copy.select}>
            {plans.map((item) => (
              <SummaryCard
                key={item.id}
                label={locale === 'ar' ? item.nameAr : item.nameEn}
                value={<bdi>{formatNumber(item.priceEgp)}</bdi>}
                unit="EGP"
                pressed={selected === item.id}
                onClick={() => setSelected(item.id)}
              />
            ))}
          </SummaryGrid>
          <PlanForm
            key={`${plan.id}:${user?.uid ?? 'signed-out'}`}
            plan={plan}
            timezone={timezone}
            reload={refresh}
            update={(saved) => {
              if (activeUid.current === (user?.uid ?? null))
                setPlans((current) => current?.map((item) => (item.id === saved.id ? saved : item)) ?? null);
            }}
          />
        </>
      ) : (
        <div role="status" aria-label={copy.loading}>
          <LoadingState rows={5} />
        </div>
      )}
    </Page>
  );
}
