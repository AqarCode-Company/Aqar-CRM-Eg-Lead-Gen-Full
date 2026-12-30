'use client';

import { useState } from 'react';
import { PROJECT_COST_CATEGORIES, type ProjectCostCategory, type ProjectCostLedger } from '@aqar/contracts/project-profitability';
import type { Locale } from '@aqar/i18n';
import { Alert, FormGrid } from '@aqar/ui/layout';
import { Button, FormField, Input, Select } from '@aqar/ui/primitives';
import { SectionCard, SummaryLine } from '@aqar/ui/workspace';
import { fetchProject, recordProjectCost } from './projectService';

const CATEGORY_LABELS: Record<ProjectCostCategory, [string, string]> = {
  labor: ['عمالة', 'Labor'], contractor: ['متعهدون', 'Contractors'], infrastructure: ['بنية تحتية', 'Infrastructure'],
  licenses: ['تراخيص', 'Licenses'], other: ['أخرى', 'Other'], uncategorized: ['غير مصنف', 'Uncategorized'],
};

export function ProjectCosts({ projectId, initial, locale }: { projectId: string; initial: ProjectCostLedger; locale: Locale }) {
  const ar = locale === 'ar';
  const [ledger, setLedger] = useState(initial);
  const [reference, setReference] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<ProjectCostCategory>('uncategorized');
  const categoryLabel = (value: ProjectCostCategory) => CATEGORY_LABELS[value][ar ? 0 : 1];
  const [reversesId, setReversesId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const money = (n: number) => `${new Intl.NumberFormat(ar ? 'ar-EG-u-nu-latn' : 'en-EG',
    { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n / 100)} EGP`;
  const reversed = new Set(ledger.entries.map((entry) => entry.reversesId).filter(Boolean));
  const save = async () => {
    setBusy(true); setError(false);
    try {
      await recordProjectCost({ projectId, reference, description, ...(reversesId ? { reversesId } : { amount, category }) });
      const current = await fetchProject(projectId);
      if (!current.costLedger) throw new Error('Missing cost ledger');
      setLedger(current.costLedger); setReference(''); setDescription(''); setAmount(''); setReversesId(''); setCategory('uncategorized');
    } catch { setError(true); } finally { setBusy(false); }
  };
  const report = ledger.profitability;
  return <SectionCard title={ar ? 'تكاليف المشروع والمساهمة النقدية' : 'Project costs and cash contribution'}>
    <SummaryLine label={ar ? 'التكاليف المسجلة' : 'Recorded costs'} value={money(report.costPiasters)} />
    {report.netCollectedPiasters !== null ? <>
      <SummaryLine label={ar ? 'صافي التحصيل' : 'Net collected'} value={money(report.netCollectedPiasters)} />
      {report.recurringCollectedPiasters != null && <SummaryLine label={ar ? 'صافي تحصيل الخدمات المتكررة' : 'Net recurring collections'} value={money(report.recurringCollectedPiasters)} />}
      <SummaryLine label={ar ? 'العمولة المحسوبة' : 'Calculated commission'} value={money(report.commissionPiasters ?? 0)} />
      <SummaryLine total label={ar ? 'المساهمة النقدية' : 'Cash contribution'} value={money(report.contributionPiasters ?? 0)} />
      <p>{ar ? 'العمولة تشمل العرض الأصلي فقط.' : 'Commission covers the original proposal only.'}</p>
    </> : <p>{ar ? 'يلزم عرض مقبول واحد مرتبط بفرصة المشروع بعملة الجنيه.' : 'A single accepted EGP proposal linked to the project opportunity is required.'}</p>}
    <p>{ar ? 'المبالغ دون الضريبة. تشمل التكاليف المسجلة فقط.' : 'Amounts exclude tax. Only recorded costs are included.'}</p>
    {ledger.categories?.map(item => <SummaryLine key={item.category} label={categoryLabel(item.category)} value={money(item.amountPiasters)} />)}
    {ledger.entries.map((entry) => <p key={entry.id}><bdi>{entry.reference}</bdi> · {entry.description} · {categoryLabel(entry.category)} · {entry.kind === 'reversal' ? (ar ? 'عكس' : 'Reversal') : (ar ? 'تكلفة' : 'Cost')} · {money(entry.amountPiasters)}</p>)}
    <FormGrid>
      <FormField label={ar ? 'العملية' : 'Entry'}><Select value={reversesId} onValueChange={setReversesId}>
        <option value="">{ar ? 'تكلفة جديدة' : 'New cost'}</option>
        {ledger.entries.filter((entry) => entry.kind === 'cost' && !reversed.has(entry.id)).map((entry) =>
          <option key={entry.id} value={entry.id}>{ar ? 'عكس' : 'Reverse'} {entry.reference}</option>)}
      </Select></FormField>
      {!reversesId && <FormField label={ar ? 'المبلغ بالجنيه' : 'Amount in EGP'}><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></FormField>}
      {!reversesId && <FormField label={ar ? 'فئة التكلفة' : 'Cost category'}><Select value={category} onValueChange={value => {
        if (PROJECT_COST_CATEGORIES.some(c => c === value)) setCategory(value as ProjectCostCategory);
      }}>{PROJECT_COST_CATEGORIES.map(value => <option key={value} value={value}>{categoryLabel(value)}</option>)}</Select></FormField>}
      <FormField label={ar ? 'المرجع' : 'Reference'}><Input maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)} /></FormField>
      <FormField label={ar ? 'الوصف أو سبب العكس' : 'Description or reversal reason'}><Input maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} /></FormField>
    </FormGrid>
    <Button disabled={busy || !reference.trim() || !description.trim() || (!reversesId && !/^\d{1,10}(\.\d{1,2})?$/.test(amount.trim()))} onClick={() => void save()}>
      {ar ? 'تسجيل العملية' : 'Record entry'}
    </Button>
    {error && <Alert tone="error">{ar ? 'تعذر الحفظ أو التحميل. تحقق من المرجع والمبلغ.' : 'Could not save or reload. Check the reference and amount.'}</Alert>}
  </SectionCard>;
}
