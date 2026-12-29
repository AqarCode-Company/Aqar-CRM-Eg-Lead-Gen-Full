"use client";
import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '@aqar/i18n';
import { Button, FormField, LoadingState, Select } from '@aqar/ui/primitives';
import { SectionCard } from '@aqar/ui/workspace';
import type { BusinessCoverage } from '@aqar/contracts/business-profile';
import type { WebsiteAddon, WebsitePlan } from '@aqar/contracts/website-pricing';
import type { ProposalClient } from './proposalService';
import { suggestFromRequirements } from './fromRequirements';

export function RequirementSuggestions({ companyId, load, published, onApply }: {
  companyId: string;
  load: NonNullable<ProposalClient['coverageForCompany']>;
  published: { plans: WebsitePlan[]; addons: WebsiteAddon[] };
  onApply: (plans: string[], addons: string[]) => void;
}) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const [coverage, setCoverage] = useState<BusinessCoverage | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [applied, setApplied] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState('');
  useEffect(() => {
    let active = true;
    setCoverage(null); setFailed(false); setApplied(false); setSelectedPlan('');
    load(companyId).then(value => { if (active) setCoverage(value); }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [companyId, load, reload]);
  const suggestions = useMemo(() => coverage ? suggestFromRequirements(coverage, published) : null, [coverage, published]);
  if (!coverage && !failed) return <LoadingState rows={1} />;
  if (failed) return <SectionCard title={ar ? 'اقتراحات المتطلبات' : 'Requirement suggestions'}>
    <p role="alert">{ar ? 'تعذر تحميل ربط المتطلبات.' : 'Requirement links could not be loaded.'}</p>
    <Button variant="secondary" onClick={() => setReload(n => n + 1)}>{ar ? 'إعادة المحاولة' : 'Retry'}</Button>
  </SectionCard>;
  if (!suggestions || !suggestions.reasons.length) return null;
  return <SectionCard title={ar ? 'اقتراحات من احتياجات العميل' : 'Suggestions from client requirements'}>
    <ul className="space-y-[var(--space-2)]">
      {suggestions.reasons.map(reason => <li key={reason.requirement}>
        <strong>{reason.requirement}</strong>
        <p className="text-xs text-[var(--muted-foreground)]">
          {reason.state === 'unlinked'
            ? ar ? 'لم يُربط بنظام بعد.' : 'No system linked yet.'
            : reason.state === 'unavailable'
              ? ar ? 'النظام أو الخدمة المنشورة غير متاحين للاقتراح.' : 'The system or published service is unavailable for suggestion.'
              : <>{ar ? 'النظام' : 'System'} {ar ? reason.system?.nameAr : reason.system?.nameEn} · {ar ? 'الخدمة' : 'Service'} {ar ? reason.system?.service?.nameAr : reason.system?.service?.nameEn}</>}
        </p>
      </li>)}
    </ul>
    {suggestions.planChoices.length > 1 && <>
      <p role="status">{ar ? 'المتطلبات تشير لباقات مختلفة. اختار الباقة المناسبة بعد المراجعة.' : 'Requirements point to different plans. Review and choose a plan.'}</p>
      <FormField label={ar ? 'الباقة المقترحة' : 'Suggested plan'}>
        <Select value={selectedPlan} onValueChange={(value) => { setSelectedPlan(value); setApplied(false); }}>
          <option value="">{ar ? 'اختر بعد المراجعة' : 'Choose after review'}</option>
          {suggestions.planCoverage.map(({ id, linkedRequirements }) => {
            const plan = published.plans.find(item => item.id === id);
            return <option key={id} value={id}>
              {ar ? plan?.nameAr : plan?.nameEn} · {linkedRequirements.length} {ar ? 'متطلبات مرتبطة' : 'linked requirements'}
            </option>;
          })}
        </Select>
      </FormField>
    </>}
    {(suggestions.planChoices.length > 0 || suggestions.addonIds.length > 0) && <>
      <Button variant="secondary" disabled={suggestions.planChoices.length > 1 && !selectedPlan}
        onClick={() => {
          onApply(suggestions.planChoices.length > 1 ? [selectedPlan] : suggestions.planChoices, suggestions.addonIds);
          setApplied(true);
        }}>
        {ar ? 'طبّق الاقتراحات بدل الاختيارات الحالية' : 'Replace current selections with suggestions'}
      </Button>
      {applied && <p role="status">{ar ? 'تم تطبيق الاقتراحات. راجع العرض قبل الحفظ.' : 'Suggestions applied. Review the proposal before saving.'}</p>}
    </>}
  </SectionCard>;
}
