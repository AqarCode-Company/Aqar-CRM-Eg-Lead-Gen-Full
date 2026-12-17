import type { PipelineStage } from '../types/crm';

/**
 * A stage or status code is a database value, not a label.
 *
 * The workspace's own pipeline stages are the first source, because a sector can name them its own way.
 * When a code is missing from that list (an older row, a code that was renamed, a demo row typed by
 * hand), the screen must still not print the raw code: it falls back to the built-in names for the
 * codes this product ships, and after that to a neutral word. Printing "proposal" in the middle of an
 * Arabic chart is the same defect as printing a raw enum in a table cell.
 */
const BUILT_IN: Record<string, { ar: string; en: string }> = {
  new: { ar: 'جديد', en: 'New' },
  contacted: { ar: 'تم التواصل', en: 'Contacted' },
  qualified: { ar: 'مؤهل', en: 'Qualified' },
  proposal: { ar: 'عرض سعر', en: 'Proposal' },
  proposal_demo: { ar: 'عرض سعر / ديمو', en: 'Proposal / Demo' },
  negotiation: { ar: 'تفاوض', en: 'Negotiation' },
  won: { ar: 'تم الفوز', en: 'Won' },
  lost: { ar: 'خسارة', en: 'Lost' },
  deferred: { ar: 'مؤجل', en: 'Deferred' },
};

export function stageLabel(
  code: string | null | undefined,
  stages: Array<Pick<PipelineStage, 'code' | 'nameAr' | 'nameEn'>>,
  locale: 'ar' | 'en',
): string {
  if (!code) return locale === 'ar' ? 'بدون مرحلة' : 'No stage';
  const own = stages.find((stage) => stage.code === code);
  const named = own ? (locale === 'ar' ? own.nameAr : own.nameEn) : '';
  if (named) return named;
  const builtIn = BUILT_IN[code];
  if (builtIn) return locale === 'ar' ? builtIn.ar : builtIn.en;
  return locale === 'ar' ? 'مرحلة أخرى' : 'Other stage';
}
