"use client";

import { useEffect, useRef, useState } from 'react';
import { callApi } from '@aqar/api-client';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { Button, FormField, Input, LoadingState, Select, Textarea } from '@aqar/ui/primitives';
import { Form } from '@aqar/ui/form';
import { SectionCard } from '@aqar/ui/workspace';
import {
  BUSINESS_MODELS, BUSINESS_SIZES, EMPTY_BUSINESS_PROFILE, INDUSTRY_TEMPLATES,
  EMPTY_HOSPITALITY_DISCOVERY,
  type BusinessProfile, type IndustryTemplate, type BusinessCoverage, type BusinessSystem,
} from '@aqar/contracts/business-profile';
import { HospitalityDiscoveryFields } from './HospitalityDiscoveryFields';

const listKeys = ['geographicMarkets', 'additionalLanguages', 'goals', 'integrations', 'functionality'] as const;
const textKeys = ['category', 'audience', 'primaryLanguage', 'digitalPresence', 'expectedUsage', 'growth', 'timeline', 'specialRequirements'] as const;
type ListKey = (typeof listKeys)[number];
type TextKey = (typeof textKeys)[number];
type Draft = Omit<BusinessProfile, ListKey | 'budgetMin' | 'budgetMax'> & Record<ListKey | 'budgetMin' | 'budgetMax', string>;

const labels: Record<ListKey | TextKey | 'model' | 'size' | 'currency' | 'budgetMin' | 'budgetMax', [string, string]> = {
  model: ['Business model', 'نموذج العمل'], size: ['Business size', 'حجم النشاط'],
  category: ['Business category', 'فئة النشاط'], audience: ['Target audience', 'الجمهور المستهدف'],
  geographicMarkets: ['Geographic markets', 'الأسواق الجغرافية'], primaryLanguage: ['Primary language', 'اللغة الأساسية'],
  additionalLanguages: ['Additional languages', 'اللغات الإضافية'], goals: ['Business goals', 'أهداف النشاط'],
  digitalPresence: ['Current digital presence', 'الحضور الرقمي الحالي'], integrations: ['Required integrations', 'التكاملات المطلوبة'],
  expectedUsage: ['Expected traffic or usage', 'الزيارات أو الاستخدام المتوقع'], functionality: ['Required functionality', 'الوظائف المطلوبة'],
  growth: ['Growth expectations', 'توقعات النمو'], budgetMin: ['Minimum budget', 'الحد الأدنى للميزانية'],
  budgetMax: ['Maximum budget', 'الحد الأقصى للميزانية'], currency: ['Currency (e.g. EGP)', 'العملة مثل EGP'],
  timeline: ['Expected delivery timeline', 'المدة المتوقعة للتسليم'], specialRequirements: ['Special requirements', 'متطلبات خاصة'],
};
const templateNames: Record<IndustryTemplate, [string, string]> = {
  hotel: ['Hotel', 'فندق'], hostel: ['Hostel', 'هوستل'], realEstate: ['Real estate', 'عقارات'],
  travel: ['Travel and tourism', 'سفر وسياحة'], restaurant: ['Restaurant', 'مطعم'], ecommerce: ['E-commerce', 'تجارة إلكترونية'],
  corporate: ['Corporate', 'شركة'], professional: ['Professional services', 'خدمات مهنية'], education: ['Education', 'تعليم'],
  healthcare: ['Healthcare', 'رعاية صحية'], startup: ['Startup', 'شركة ناشئة'], custom: ['Custom', 'مخصص'],
};
const promptArabic: Record<string, string> = {
  'Room types': 'أنواع الغرف', Availability: 'التوافر', 'Direct booking': 'الحجز المباشر', 'Guest contact': 'التواصل مع الضيوف',
  'Bed availability': 'توافر الأسرّة', 'Property listings': 'عرض العقارات', 'Search and filters': 'البحث والفلاتر',
  'Enquiry forms': 'نماذج الاستفسار', 'Tour listings': 'عرض الرحلات', 'Booking enquiries': 'استفسارات الحجز',
  Menu: 'قائمة الطعام', 'Table reservations': 'حجز الطاولات', 'Location and hours': 'الموقع وساعات العمل',
  'Product catalogue': 'كتالوج المنتجات', Cart: 'سلة التسوق', Checkout: 'إتمام الشراء',
  'Company profile': 'نبذة الشركة', Services: 'الخدمات', 'Contact forms': 'نماذج التواصل',
  'Case studies': 'دراسات الحالة', 'Consultation booking': 'حجز الاستشارات', Courses: 'الدورات',
  'Admissions enquiries': 'استفسارات القبول', Schedules: 'الجداول', 'Practitioner profiles': 'ملفات الممارسين',
  'Appointment enquiries': 'استفسارات المواعيد', 'Product overview': 'نبذة المنتج', 'Lead capture': 'جمع طلبات التواصل', Analytics: 'التحليلات',
};
const optionNames: Record<string, [string, string]> = {
  unspecified: ['Unspecified', 'غير محدد'], b2b: ['B2B', 'شركات لشركات'], b2c: ['B2C', 'شركات لأفراد'],
  b2b2c: ['B2B2C', 'شركات لشركات لأفراد'], marketplace: ['Marketplace', 'سوق متعدد البائعين'], other: ['Other', 'أخرى'],
  solo: ['Solo', 'فردي'], small: ['Small', 'صغير'], medium: ['Medium', 'متوسط'], large: ['Large', 'كبير'],
};
function toDraft(profile: BusinessProfile): Draft {
  const draft = { ...profile, budgetMin: profile.budgetMin?.toString() ?? '', budgetMax: profile.budgetMax?.toString() ?? '' } as unknown as Draft;
  for (const key of listKeys) draft[key] = profile[key].join('\n');
  return draft;
}
function toProfile(draft: Draft): BusinessProfile {
  const result = { ...draft, budgetMin: draft.budgetMin.trim() ? Number(draft.budgetMin) : null,
    budgetMax: draft.budgetMax.trim() ? Number(draft.budgetMax) : null, currency: draft.currency.trim().toUpperCase() } as unknown as BusinessProfile;
  for (const key of listKeys) result[key] = [...new Set(draft[key].split('\n').map(s => s.trim()).filter(Boolean))];
  const requirements = new Set([...result.functionality, ...result.integrations]);
  result.requirementLinks = (draft.requirementLinks ?? []).filter(link => requirements.has(link.requirement));
  return result;
}

/** Discovery belongs to the company; existing identity, sector and website stay on its record. */
export function CompanyBusinessProfileCard({ companyId }: { companyId: string }) {
  const { locale } = useI18n();
  const ar = locale === 'ar';
  const currentLocale = useRef(locale);
  currentLocale.current = locale;
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [draft, setDraft] = useState<Draft>(() => toDraft(EMPTY_BUSINESS_PROFILE));
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [template, setTemplate] = useState<IndustryTemplate>('custom');
  const [systems, setSystems] = useState<BusinessSystem[] | null>(null);
  const [systemsError, setSystemsError] = useState(false);
  const [systemsReload, setSystemsReload] = useState(0);
  const pick = (pair: [string, string]) => pair[ar ? 1 : 0];

  useEffect(() => {
    let active = true;
    setProfile(null); setEditing(false); setError(null); setSaved(false);
    callApi<{ profile: BusinessProfile }>('company-business-profile-get', { companyId }).then(
      res => { if (active) { setProfile(res.profile); setDraft(toDraft(res.profile)); } },
      err => { if (active) setError(formatAppError(err, currentLocale.current)); },
    );
    return () => { active = false; };
  }, [companyId, reload]);

  useEffect(() => {
    if (!editing && !profile?.requirementLinks?.length) return;
    let active = true;
    setSystems(null); setSystemsError(false);
    callApi<BusinessCoverage>('company-business-coverage', { companyId }).then(
      res => { if (active) setSystems(res.systems); },
      () => { if (active) setSystemsError(true); },
    );
    return () => { active = false; };
  }, [companyId, editing, systemsReload, profile?.requirementLinks?.length]);

  const save = async () => {
    if (busy) return;
    const next = toProfile(draft);
    if (next.hospitalityDiscovery && [
      next.hospitalityDiscovery.rooms, next.hospitalityDiscovery.properties,
      next.hospitalityDiscovery.outlets, next.hospitalityDiscovery.employees,
    ].some(n => n !== null && (!Number.isInteger(n) || n < 0 || n > 1_000_000))) {
      setError(ar ? 'راجع أعداد المنشآت والغرف والمنافذ والموظفين.' : 'Check the property, room, outlet and employee counts.');
      return;
    }
    if ([next.budgetMin, next.budgetMax].some(n => n !== null && (!Number.isFinite(n) || n < 0)) ||
      (next.budgetMin !== null && next.budgetMax !== null && next.budgetMin > next.budgetMax) ||
      ((next.budgetMin !== null || next.budgetMax !== null) && !/^[A-Z]{3}$/.test(next.currency))) {
      setError(ar ? 'راجع نطاق الميزانية والعملة.' : 'Check the budget range and currency.');
      return;
    }
    setBusy(true); setError(null);
    try {
      const res = await callApi<{ profile: BusinessProfile }>('company-business-profile-save', { companyId, profile: next });
      setProfile(res.profile); setDraft(toDraft(res.profile)); setEditing(false); setSaved(true);
    } catch (err) { setError(formatAppError(err, locale)); }
    finally { setBusy(false); }
  };
  const applyTemplate = () => {
    const prompts = INDUSTRY_TEMPLATES[template].map(s => ar ? (promptArabic[s] ?? s) : s);
    setDraft(d => ({ ...d, functionality: [...new Set([...d.functionality.split('\n').map(s => s.trim()).filter(Boolean), ...prompts])].join('\n') }));
  };

  return <SectionCard title={ar ? 'ملف النشاط التجاري' : 'Business profile'}>
    {error && <p role="alert" className="crm-alert" data-tone="error">{error}</p>}
    {!profile && !error && <LoadingState rows={2} />}
    {!profile && error && <Button variant="secondary" onClick={() => setReload(n => n + 1)}>{ar ? 'إعادة المحاولة' : 'Retry'}</Button>}
    {profile && !editing && <>
      {saved && <p role="status">{ar ? 'تم حفظ الملف.' : 'Profile saved.'}</p>}
      {profile.version === 0 ? <p>{ar ? 'لم تُسجل متطلبات النشاط بعد.' : 'Business requirements have not been recorded yet.'}</p> :
        <dl className="crm-grid-2">
          {(['model', 'size', ...textKeys, ...listKeys, 'budgetMin', 'budgetMax', 'currency'] as const).map(key => {
            const value = profile[key];
            if (value === '' || value === null || (Array.isArray(value) && !value.length)) return null;
            const display = key === 'model' || key === 'size' ? pick(optionNames[String(value)] ?? [String(value), String(value)]) : Array.isArray(value) ? value.join(' · ') : String(value);
            return <div key={key}><dt className="text-xs text-[var(--muted-foreground)]">{pick(labels[key])}</dt><dd>{display}</dd></div>;
          })}
        </dl>}
      {!!profile.requirementLinks?.length && <section aria-label={ar ? 'روابط المتطلبات' : 'Requirement links'} className="space-y-[var(--space-2)]">
        <h3>{ar ? 'روابط المتطلبات بالأنظمة' : 'Requirements linked to systems'}</h3>
        {!systems && !systemsError && <LoadingState rows={1} />}
        {systemsError && <>
          <p role="alert">{ar ? 'تعذر تحميل الأنظمة المرتبطة.' : 'Linked systems could not be loaded.'}</p>
          <Button type="button" variant="secondary" onClick={() => setSystemsReload(n => n + 1)}>{ar ? 'إعادة المحاولة' : 'Retry'}</Button>
        </>}
        {systems && <dl>{profile.requirementLinks.map(link => {
          const system = systems.find(item => item.id === link.systemId);
          return <div key={link.requirement}>
            <dt dir="auto">{link.requirement}</dt>
            <dd dir="auto">{system ? (ar ? system.nameAr : system.nameEn) : (ar ? 'نظام لم يعد متاحًا' : 'System no longer available')}</dd>
          </div>;
        })}</dl>}
      </section>}
      {profile.hospitalityDiscovery && <HospitalityDiscoveryFields value={profile.hospitalityDiscovery} arabic={ar} />}
      <Button variant="secondary" onClick={() => { setEditing(true); setSaved(false); setError(null); }}>{ar ? 'تعديل الملف' : 'Edit profile'}</Button>
    </>}
    {profile && editing && <Form onSubmit={e => { e.preventDefault(); void save(); }} className="space-y-[var(--space-4)]">
      <div className="crm-grid-2">
        {(['model', 'size'] as const).map(key => <FormField key={key} label={pick(labels[key])}>
          <Select value={draft[key]} onChange={e => setDraft(d => ({ ...d, [key]: e.target.value }))}>
            {(key === 'model' ? BUSINESS_MODELS : BUSINESS_SIZES).map(v => <option key={v} value={v}>{pick(optionNames[v]!)}</option>)}
          </Select>
        </FormField>)}
        {textKeys.map(key => <FormField key={key} label={pick(labels[key])}>
          <Input value={draft[key]} maxLength={500} onChange={e => setDraft(d => ({ ...d, [key]: e.target.value }))} />
        </FormField>)}
        {(['budgetMin', 'budgetMax', 'currency'] as const).map(key => <FormField key={key} label={pick(labels[key])}>
          <Input value={draft[key]} type={key === 'currency' ? 'text' : 'number'} min={key === 'currency' ? undefined : 0}
            step={key === 'currency' ? undefined : 'any'} maxLength={key === 'currency' ? 3 : undefined}
            onChange={e => setDraft(d => ({ ...d, [key]: e.target.value }))} />
        </FormField>)}
      </div>
      <div className="crm-grid-2">
        <FormField label={ar ? 'قالب اقتراحات المجال' : 'Industry discovery template'}>
          <Select value={template} onChange={e => setTemplate(e.target.value as IndustryTemplate)}>
            {(Object.keys(templateNames) as IndustryTemplate[]).map(key => <option key={key} value={key}>{pick(templateNames[key])}</option>)}
          </Select>
        </FormField>
        <Button type="button" variant="secondary" disabled={template === 'custom'} onClick={applyTemplate}>{ar ? 'أضف الوظائف المقترحة' : 'Add suggested functionality'}</Button>
      </div>
      {draft.hospitalityDiscovery
        ? <>
          <HospitalityDiscoveryFields value={draft.hospitalityDiscovery} arabic={ar}
            onChange={hospitalityDiscovery => setDraft(d => ({ ...d, hospitalityDiscovery }))} />
          <Button type="button" variant="secondary" onClick={() => setDraft(d => ({
            ...d, hospitalityDiscovery: null,
          }))}>{ar ? 'إزالة قسم الضيافة' : 'Remove hospitality section'}</Button>
        </>
        : <Button type="button" variant="secondary" onClick={() => setDraft(d => ({
          ...d, hospitalityDiscovery: { ...EMPTY_HOSPITALITY_DISCOVERY },
        }))}>{ar ? 'أضف اكتشاف الضيافة' : 'Add hospitality discovery'}</Button>}
      <p className="text-xs text-[var(--muted-foreground)]">{ar ? 'اكتب كل قيمة في سطر منفصل. عدّل اقتراحات القالب قبل الحفظ.' : 'Enter one value per line. Edit template suggestions before saving.'}</p>
      <div className="crm-grid-2">{listKeys.map(key => <FormField key={key} label={pick(labels[key])}>
        <Textarea value={draft[key]} onChange={e => setDraft(d => ({ ...d, [key]: e.target.value }))} />
      </FormField>)}</div>
      <div className="space-y-[var(--space-2)]">
        <h3>{ar ? 'ربط المتطلبات بأنظمة السوق' : 'Link requirements to market systems'}</h3>
        <p className="text-xs text-[var(--muted-foreground)]">{ar
          ? 'اختار النظام الذي يغطي كل وظيفة أو تكامل بعد المراجعة. الربط يتيح اقتراح الخدمة في العرض.'
          : 'Review each function or integration and link its system. Linked systems can suggest services in a proposal.'}</p>
        {systemsError && <><p role="alert">{ar ? 'تعذر تحميل الأنظمة.' : 'Systems could not be loaded.'}</p>
          <Button type="button" variant="secondary" onClick={() => setSystemsReload(n => n + 1)}>{ar ? 'إعادة المحاولة' : 'Retry'}</Button></>}
        {!systems && !systemsError && <LoadingState rows={1} />}
        {systems && [...new Set([draft.functionality, draft.integrations].flatMap(s => s.split('\n').map(v => v.trim()).filter(Boolean)))].map(requirement =>
          <FormField key={requirement} label={requirement}>
            <Select value={draft.requirementLinks?.find(link => link.requirement === requirement)?.systemId ?? ''}
              onValueChange={systemId => setDraft(d => ({
                ...d, requirementLinks: [
                  ...(d.requirementLinks ?? []).filter(link => link.requirement !== requirement),
                  ...(systemId ? [{ requirement, systemId }] : []),
                ],
              }))}>
              <option value="">{ar ? 'بدون ربط' : 'No link'}</option>
              {(draft.requirementLinks ?? []).filter(link => link.requirement === requirement && !systems.some(s => s.id === link.systemId)).map(link =>
                <option key={link.systemId} value={link.systemId}>{ar ? 'نظام لم يعد متاحًا' : 'System no longer available'}</option>)}
              {systems.map(system => <option key={system.id} value={system.id}>{ar ? system.nameAr : system.nameEn}</option>)}
            </Select>
          </FormField>)}
      </div>
      <div className="crm-row">
        <Button type="submit" loading={busy}>{ar ? 'حفظ' : 'Save'}</Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={() => { setDraft(toDraft(profile)); setEditing(false); setError(null); }}>{ar ? 'إلغاء' : 'Cancel'}</Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={() => setReload(n => n + 1)}>{ar ? 'إعادة تحميل الملف' : 'Reload profile'}</Button>
      </div>
    </Form>}
  </SectionCard>;
}
