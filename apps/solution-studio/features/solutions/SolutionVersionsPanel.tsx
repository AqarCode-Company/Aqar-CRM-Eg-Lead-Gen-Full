'use client';
import { useCallback, useEffect, useState } from 'react';
import { callApi } from '@aqar/api-client';
import type { Locale } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { Alert, Grid, Inset } from '@aqar/ui/layout';
import { Button, FormField, Input, Select } from '@aqar/ui/primitives';
import { SectionCard } from '@aqar/ui/workspace';
import {
  briefStatusLabel,
  feasibilityOptions,
  requirementKindLabel,
  requirementPriorityLabel,
  riskSeverityLabel,
} from './solutionLabels';
import { compareSnapshots, type BriefField, type SolutionVersion, type VersionList } from './solutionVersions';

const COPY = {
  ar: {
    title: 'نسخ وبدائل البريف', label: 'اسم النسخة أو البديل', version: 'حفظ نسخة', alternative: 'حفظ بديل',
    first: 'النسخة الأولى', second: 'النسخة الثانية', compare: 'مقارنة', same: 'مفيش فرق بين النسختين.',
    unreadable: 'واحدة من النسختين محفوظة ناقصة، ومش ممكن تتقارن.', missing: 'مش موجود', days: 'يوم',
    older: (limit: number) => `ظاهر آخر ${limit} نسخة بس. النسخ الأقدم محفوظة ومش معروضة هنا.`,
    fields: {
      title: 'العنوان', problem: 'المشكلة', proposedSolution: 'الحل', scopeIncluded: 'داخل النطاق', scopeExcluded: 'خارج النطاق',
      feasibilityVerdict: 'الجدوى', feasibilityNotes: 'ملاحظات الجدوى', status: 'الحالة',
      blueprintSummary: 'ملخص مخطط التسليم', blueprintStatus: 'حالة مخطط التسليم',
    } satisfies Record<BriefField, string>,
    lists: { requirements: 'متطلب', risks: 'مخاطرة', features: 'خاصية', steps: 'خطوة' } satisfies Record<VersionList, string>,
    feature: { proposed: 'مقترحة', accepted: 'مقبولة', deferred: 'مؤجلة', dropped: 'ملغية' } as Record<string, string>,
    blueprint: { draft: 'مسودة', ready: 'جاهز', handed_off: 'اتسلّم', archived: 'مؤرشف' } as Record<string, string>,
  },
  en: {
    title: 'Brief versions and alternatives', label: 'Version or alternative name', version: 'Save version', alternative: 'Save alternative',
    first: 'First version', second: 'Second version', compare: 'Compare', same: 'The two versions are the same.',
    unreadable: 'One of these versions was saved incomplete and cannot be compared.', missing: 'Not there', days: 'days',
    older: (limit: number) => `Only the latest ${limit} versions are shown. Older ones are kept but not listed here.`,
    fields: {
      title: 'Title', problem: 'Problem', proposedSolution: 'Solution', scopeIncluded: 'In scope', scopeExcluded: 'Out of scope',
      feasibilityVerdict: 'Feasibility', feasibilityNotes: 'Feasibility notes', status: 'Status',
      blueprintSummary: 'Delivery blueprint summary', blueprintStatus: 'Delivery blueprint status',
    } satisfies Record<BriefField, string>,
    lists: { requirements: 'Requirement', risks: 'Risk', features: 'Feature', steps: 'Step' } satisfies Record<VersionList, string>,
    feature: { proposed: 'Proposed', accepted: 'Accepted', deferred: 'Deferred', dropped: 'Dropped' } as Record<string, string>,
    blueprint: { draft: 'Draft', ready: 'Ready', handed_off: 'Handed off', archived: 'Archived' } as Record<string, string>,
  },
};

/** The stored value in words: the columns hold machine values such as `non_functional`. */
function fieldText(field: BriefField, value: string, locale: Locale): string {
  if (field === 'status') return briefStatusLabel(value, locale);
  if (field === 'blueprintStatus') return COPY[locale].blueprint[value] ?? value;
  if (field === 'feasibilityVerdict') return feasibilityOptions(locale).find((option) => option.value === value)?.label ?? value;
  return value;
}

function rowText(list: VersionList, parts: string[], locale: Locale): string {
  const [name = '', a = '', b = '', c = ''] = parts;
  const words = {
    requirements: () => [name, requirementKindLabel(a, locale), requirementPriorityLabel(b, locale)],
    risks: () => [name, riskSeverityLabel(a, locale), b],
    features: () => [name, requirementPriorityLabel(a, locale), COPY[locale].feature[b] ?? b, c],
    steps: () => [name, a, b, c && `${c} ${COPY[locale].days}`],
  }[list]();
  return words.filter(Boolean).join(' · ');
}

export function SolutionVersionsPanel({ briefId, locale }: { briefId: string; locale: Locale }) {
  const copy = COPY[locale];
  const [versions, setVersions] = useState<SolutionVersion[]>([]);
  const [olderLimit, setOlderLimit] = useState<number | null>(null);
  const [label, setLabel] = useState('');
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [comparing, setComparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const result = await callApi<{ versions?: SolutionVersion[]; hasOlderVersions?: boolean; versionLimit?: number }>('solution-brief-get', { id: briefId });
    setVersions(result.versions ?? []);
    setOlderLimit(result.hasOlderVersions ? result.versionLimit ?? null : null);
  }, [briefId]);
  useEffect(() => {
    let active = true;
    void load().catch((err: unknown) => { if (active) setError(formatAppError(err, locale)); });
    return () => { active = false; };
  }, [load, locale]);
  const capture = async (kind: SolutionVersion['kind']) => {
    setBusy(true);
    setError(null);
    try {
      await callApi('solution-brief-save', { captureVersion: { briefId, label: label.trim(), kind } });
      setLabel('');
      await load();
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setBusy(false);
    }
  };
  const left = versions.find((v) => v.id === first);
  const right = versions.find((v) => v.id === second);
  const options = versions.map((v) => <option key={v.id} value={v.id}>v{v.versionNo} · {v.label}</option>);
  return (
    <SectionCard title={copy.title} count={versions.length || null}>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="crm-row" data-align="end" data-space="loose">
        <FormField label={copy.label} className="min-w-0 flex-1">
          <Input value={label} maxLength={200} onChange={(e) => setLabel(e.target.value)} />
        </FormField>
        <Button size="sm" disabled={busy || !label.trim()} onClick={() => void capture('version')}>{copy.version}</Button>
        <Button size="sm" disabled={busy || !label.trim()} variant="secondary" onClick={() => void capture('alternative')}>{copy.alternative}</Button>
      </div>
      {olderLimit !== null && <p className="crm-card-heading-note">{copy.older(olderLimit)}</p>}
      {versions.length > 1 && (
        <>
          <div className="crm-row" data-align="end" data-space="loose" data-divider="top">
            <FormField label={copy.first} className="min-w-0 flex-1">
              <Select value={first} onChange={(e) => { setFirst(e.target.value); setComparing(false); }}>
                <option value="">—</option>
                {options}
              </Select>
            </FormField>
            <FormField label={copy.second} className="min-w-0 flex-1">
              <Select value={second} onChange={(e) => { setSecond(e.target.value); setComparing(false); }}>
                <option value="">—</option>
                {options}
              </Select>
            </FormField>
            <Button size="sm" variant="secondary" disabled={!first || !second || first === second} onClick={() => setComparing(true)}>{copy.compare}</Button>
          </div>
          {comparing && left && right && <Comparison first={left} second={right} locale={locale} />}
        </>
      )}
    </SectionCard>
  );
}

function Comparison({ first, second, locale }: { first: SolutionVersion; second: SolutionVersion; locale: Locale }) {
  const copy = COPY[locale];
  if (!first.snapshot || !second.snapshot) return <p role="status">{copy.unreadable}</p>;
  const { fields, lists } = compareSnapshots(first.snapshot, second.snapshot);
  if (!fields.length && !lists.length) return <p role="status">{copy.same}</p>;
  const rows = [
    ...fields.map(({ field, ...pair }) => ({
      key: field, name: copy.fields[field], first: fieldText(field, pair.first, locale), second: fieldText(field, pair.second, locale),
    })),
    ...lists.map((row) => ({
      key: `${row.list}-${row.id}`, name: copy.lists[row.list],
      first: row.first && rowText(row.list, row.first, locale), second: row.second && rowText(row.list, row.second, locale),
    })),
  ];
  return (
    <div className="crm-stack">
      {rows.map((row) => (
        <Inset key={row.key}>
          <h3 className="text-xs font-semibold">{row.name}</h3>
          <Grid columns={2}>
            <p className="text-sm" dir="auto">v{first.versionNo} · {row.first || copy.missing}</p>
            <p className="text-sm" dir="auto">v{second.versionNo} · {row.second || copy.missing}</p>
          </Grid>
        </Inset>
      ))}
    </div>
  );
}
