import type { Locale } from '@aqar/i18n';

/**
 * The words the delivery screen shows for the values the database stores.
 *
 * The columns hold machine values - `in_progress`, `amber`, `non_functional` - and a screen that
 * renders them raw shows English tokens to an Arabic reader. Every value the schema allows has a
 * label here, in both languages, so a new value cannot silently fall through: the lookup returns
 * the raw value only when a migration added something this file has not learned yet.
 */
export type LabelMap = Record<string, string>;

const PROJECT_STATUS: Record<Locale, LabelMap> = {
  en: { planned: 'Planned', in_progress: 'In progress', blocked: 'Blocked', delivered: 'Delivered', closed: 'Closed' },
  ar: { planned: 'مخطّط', in_progress: 'جاري', blocked: 'متوقف', delivered: 'تم التسليم', closed: 'مقفول' },
};

const PROJECT_HEALTH: Record<Locale, LabelMap> = {
  en: { unknown: 'Not assessed', green: 'Healthy', amber: 'At risk', red: 'Critical' },
  ar: { unknown: 'مش متقيّم', green: 'سليم', amber: 'في خطر', red: 'حرج' },
};

const MILESTONE_STATUS: Record<Locale, LabelMap> = {
  en: { pending: 'Pending', reached: 'Reached', missed: 'Missed' },
  ar: { pending: 'قيد الانتظار', reached: 'تم الوصول', missed: 'فائتة' },
};

const DELIVERABLE_KIND: Record<Locale, LabelMap> = {
  en: { document: 'Document', access: 'Access', training: 'Training', handover: 'Handover', other: 'Other' },
  ar: { document: 'مستند', access: 'صلاحية وصول', training: 'تدريب', handover: 'تسليم', other: 'أخرى' },
};

const DELIVERABLE_STATUS: Record<Locale, LabelMap> = {
  en: { pending: 'Pending', shared: 'Shared', accepted: 'Accepted', rejected: 'Rejected' },
  ar: { pending: 'قيد الانتظار', shared: 'تم المشاركة', accepted: 'مقبول', rejected: 'مرفوض' },
};

export const projectStatusLabel = (value: string, locale: Locale): string => PROJECT_STATUS[locale][value] ?? value;
export const projectHealthLabel = (value: string, locale: Locale): string => PROJECT_HEALTH[locale][value] ?? value;
export function projectCompanyName(
  company: { companyNameAr?: string | null; companyNameEn?: string | null },
  locale: Locale,
): string | null {
  return (locale === 'ar' ? company.companyNameAr : company.companyNameEn) ||
    (locale === 'ar' ? company.companyNameEn : company.companyNameAr) || null;
}
export const milestoneStatusLabel = (value: string, locale: Locale): string => MILESTONE_STATUS[locale][value] ?? value;
export const deliverableKindLabel = (value: string, locale: Locale): string => DELIVERABLE_KIND[locale][value] ?? value;
export const deliverableStatusLabel = (value: string, locale: Locale): string => DELIVERABLE_STATUS[locale][value] ?? value;

/** The options a picker offers, so the list and the label map cannot drift apart. */
const optionsOf = (labels: Record<Locale, LabelMap>) => (locale: Locale): Array<{ value: string; label: string }> =>
  Object.entries(labels[locale]).map(([value, label]) => ({ value, label }));

export const projectStatusOptions = optionsOf(PROJECT_STATUS);
export const projectHealthOptions = optionsOf(PROJECT_HEALTH);
export const milestoneStatusOptions = optionsOf(MILESTONE_STATUS);
export const deliverableKindOptions = optionsOf(DELIVERABLE_KIND);
export const deliverableStatusOptions = optionsOf(DELIVERABLE_STATUS);

type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'error';
export const projectStatusTone = (value: string): Tone =>
  value === 'in_progress' ? 'info' : value === 'blocked' ? 'error' : value === 'delivered' ? 'success' : 'neutral';
export const projectHealthTone = (value: string): Tone =>
  value === 'green' ? 'success' : value === 'amber' ? 'warning' : value === 'red' ? 'error' : 'neutral';
