import type { Locale } from '@aqar/i18n';

/**
 * The words the solution screen shows for the values the database stores.
 *
 * The columns hold machine values - `non_functional`, `should`, `conditional` - and a screen that
 * renders them raw shows English tokens to an Arabic reader. Every value migration 0040 allows has
 * a label here in both languages, so a new value cannot silently fall through: the lookup returns
 * the raw value only when a migration added something this file has not learned yet.
 */
export type LabelMap = Record<string, string>;

const BRIEF_STATUS: Record<Locale, LabelMap> = {
  en: { draft: 'Draft', review: 'In review', approved: 'Approved', archived: 'Archived' },
  ar: { draft: 'مسودة', review: 'قيد المراجعة', approved: 'معتمد', archived: 'مؤرشف' },
};

const FEASIBILITY: Record<Locale, LabelMap> = {
  en: {
    unknown: 'Not assessed',
    feasible: 'Feasible',
    conditional: 'Feasible with conditions',
    infeasible: 'Not feasible',
  },
  ar: {
    unknown: 'مش متقيّم',
    feasible: 'ممكن',
    conditional: 'ممكن بشروط',
    infeasible: 'مش ممكن',
  },
};

const REQUIREMENT_KIND: Record<Locale, LabelMap> = {
  en: { functional: 'Functional', non_functional: 'Non-functional' },
  ar: { functional: 'وظيفي', non_functional: 'غير وظيفي' },
};

const REQUIREMENT_PRIORITY: Record<Locale, LabelMap> = {
  en: { must: 'Must', should: 'Should', could: 'Could', wont: "Won't" },
  ar: { must: 'لازم', should: 'يفضّل', could: 'ممكن', wont: 'مش مطلوب' },
};

const RISK_SEVERITY: Record<Locale, LabelMap> = {
  en: { low: 'Low', medium: 'Medium', high: 'High' },
  ar: { low: 'منخفضة', medium: 'متوسطة', high: 'عالية' },
};

export const briefStatusLabel = (value: string, locale: Locale): string => BRIEF_STATUS[locale][value] ?? value;
export const requirementKindLabel = (value: string, locale: Locale): string =>
  REQUIREMENT_KIND[locale][value] ?? value;
export const requirementPriorityLabel = (value: string, locale: Locale): string =>
  REQUIREMENT_PRIORITY[locale][value] ?? value;
export const riskSeverityLabel = (value: string, locale: Locale): string => RISK_SEVERITY[locale][value] ?? value;

/** The options a picker offers, so the list and the label map cannot drift apart. */
const optionsFrom = (map: LabelMap): Array<{ value: string; label: string }> =>
  Object.entries(map).map(([value, label]) => ({ value, label }));

export const briefStatusOptions = (locale: Locale) => optionsFrom(BRIEF_STATUS[locale]);
export const briefStatusTone = (value: string): 'info' | 'success' | 'neutral' =>
  value === 'review' ? 'info' : value === 'approved' ? 'success' : 'neutral';
export const riskSeverityTone = (value: string): 'error' | 'warning' | 'neutral' =>
  value === 'high' ? 'error' : value === 'medium' ? 'warning' : 'neutral';
export const feasibilityOptions = (locale: Locale) => optionsFrom(FEASIBILITY[locale]);
export const requirementKindOptions = (locale: Locale) => optionsFrom(REQUIREMENT_KIND[locale]);
export const requirementPriorityOptions = (locale: Locale) => optionsFrom(REQUIREMENT_PRIORITY[locale]);
export const riskSeverityOptions = (locale: Locale) => optionsFrom(RISK_SEVERITY[locale]);

/**
 * The status moves the schema allows, and the words for each.
 *
 * 0040 constrains `status` to draft, review, approved and archived, and the API accepts any of the
 * four on a save. What it does not define is which move is legitimate from which - so the screen
 * offers the moves that mean something for the work (a draft is sent to review, a reviewed brief is
 * approved, an approved one is archived, and each of those can be taken back) and offers no others.
 * A transition that the domain later restricts belongs in this table, not in the view.
 */
const TRANSITIONS: Record<string, string[]> = {
  draft: ['review', 'archived'],
  review: ['approved', 'draft'],
  approved: ['archived', 'review'],
  archived: ['draft'],
};

const TRANSITION_LABEL: Record<Locale, Record<string, string>> = {
  en: {
    'draft>review': 'Send to review',
    'draft>archived': 'Archive',
    'review>approved': 'Approve',
    'review>draft': 'Back to draft',
    'approved>archived': 'Archive',
    'approved>review': 'Reopen for review',
    'archived>draft': 'Restore to draft',
  },
  ar: {
    'draft>review': 'ابعت للمراجعة',
    'draft>archived': 'أرشف',
    'review>approved': 'اعتمد',
    'review>draft': 'رجّع لمسودة',
    'approved>archived': 'أرشف',
    'approved>review': 'رجّع للمراجعة',
    'archived>draft': 'رجّع لمسودة',
  },
};

/** The statuses a brief in `from` may move to, in the order the screen offers them. */
export const allowedStatusMoves = (from: string): string[] => TRANSITIONS[from] ?? [];

/** The button's words for one move. A move this table has not learned falls back to the target. */
export function statusMoveLabel(from: string, to: string, locale: Locale): string {
  return TRANSITION_LABEL[locale][`${from}>${to}`] ?? briefStatusLabel(to, locale);
}
