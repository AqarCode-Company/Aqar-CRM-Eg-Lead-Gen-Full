import { formatAppError } from '@aqar/shared-utils';
import type { Locale } from '@aqar/i18n';
import type { Certainty, ItemKind, ResearchProject, ResearchStatus } from './researchService';

/** Every word the research screens say, in both languages. */
const en = {
  title: 'Research projects',
  subtitle: 'What you are asking the market, what you found, and what you concluded.',
  create: 'New project',
  edit: 'Edit project',
  search: 'Search by title',
  allStatuses: 'All but archived',
  statusLabel: 'Status',
  emptyTitle: 'No research project yet',
  emptyBody: 'Start with one question you need the market to answer.',
  noMatchTitle: 'No project matches',
  noMatchBody: 'Clear the search, choose another status, or widen the market and place in the header.',
  showMore: 'Show more',
  retry: 'Try again',
  back: 'Back to projects',
  backToProject: 'Back to the project',
  save: 'Save',
  add: 'Add',
  cancel: 'Cancel',
  close: 'Close',
  remove: 'Delete',
  editItem: 'Edit',
  removeTitle: 'Delete this for good?',
  saved: 'Saved.',
  removed: 'Deleted.',
  moved: 'The project moved.',
  name: 'Title',
  summary: 'Summary',
  scope: 'Done for',
  internal: 'Our own use',
  client: 'A client',
  company: 'Company',
  companySearch: 'Type a company name',
  companyNone: 'No company matches.',
  companyChoose: 'Choose the company',
  market: 'Market',
  place: 'Place',
  scopeFailed: 'The market and place list could not be loaded, so what is stored stays as it is.',
  idea: 'Started from idea',
  noIdea: 'No idea',
  startsOn: 'Starts',
  dueOn: 'Due',
  concludedOn: 'Concluded',
  counts: (questions: string, open: string, findings: string) =>
    `Questions: ${questions} · Open: ${open} · Findings: ${findings}`,
  closedNote: 'This project is closed and read-only. Reopen it to change it.',
  archivedNote: 'This project is archived and read-only. Restore it to change it.',
  report: 'Report',
  print: 'Print',
  reportTitle: 'Research report',
  reportDraft: 'The project is not concluded yet, so this report may still change.',
  nothing: 'Nothing recorded.',
  text: 'Text',
  note: 'Note',
  answer: 'Answer',
  state: 'State',
  findings: 'Findings',
  findingsHint: 'What you learned, and how sure you are of it.',
  findingText: 'Finding',
  certaintyLabel: 'How certain',
  question: 'Answers the question',
  noQuestion: 'No single question',
  sources: 'Sources',
  sourceSearch: 'Search your evidence library',
  noSources: 'No source matches. Record it in the evidence library first.',
  evidenceLink: 'Open the evidence library',
  sourceNeeded: 'A verified finding cites at least one source.',
  sourceMissing: 'Its source was deleted. Cite another, or lower its certainty.',
  test: 'Record a test',
  outcome: 'What it showed',
  testNote: 'What was tested, and how',
  basedOn: 'Based on the finding',
  noFinding: 'No single finding',
  itemsMissing: 'Nothing here yet.',
  transitions: {
    start: 'Start research',
    conclude: 'Conclude',
    reopen: 'Reopen',
    archive: 'Archive',
    restore: 'Restore',
  },
  statuses: { draft: 'Draft', active: 'In progress', concluded: 'Concluded', archived: 'Archived' } as Record<ResearchStatus, string>,
  kinds: {
    objective: { title: 'Objectives', one: 'Objective', hint: 'What this research is for.' },
    question: { title: 'Questions', one: 'Question', hint: 'What you need the market to answer.' },
    hypothesis: { title: 'Hypotheses', one: 'Hypothesis', hint: 'What you believe, until a test says otherwise.' },
    conclusion: { title: 'Conclusions', one: 'Conclusion', hint: 'What to do about it.' },
  } as Record<ItemKind, { title: string; one: string; hint: string }>,
  states: {
    open: 'Open',
    met: 'Met',
    answered: 'Answered',
    dropped: 'Dropped',
    untested: 'Not tested',
    supported: 'Supported',
    refuted: 'Refuted',
    inconclusive: 'Inconclusive',
  } as Record<string, string>,
  certainties: { verified: 'Verified', estimate: 'Estimate', assumption: 'Assumption' } as Record<Certainty, string>,
  errors: {
    question_required: 'Add a question before you start the research.',
    conclusion_required: 'Add a conclusion before you conclude the project.',
    company_required: 'Choose the company this research is for.',
    source_required: 'A verified finding cites at least one source.',
    project_closed: 'This project was closed. Reopen it to change it.',
    invalid_dates: 'The due date is before the start date.',
    invalid_transition: 'The project moved since this page loaded. Reload to see where it is.',
    not_found: 'This record is no longer there.',
    too_long: 'That is too long. Shorten it and save again.',
    bad_company: 'That company is no longer available. Choose another.',
    bad_market: 'That market is no longer available. Choose another.',
    bad_place: 'That place is no longer available. Choose another.',
    bad_source: 'One of the sources is no longer in the library. Choose again.',
  } as Record<string, string>,
};

export type ResearchCopy = typeof en;

const ar: ResearchCopy = {
  title: 'مشاريع البحث',
  subtitle: 'بتسأل السوق عن إيه، لقيت إيه، ووصلت لإيه.',
  create: 'مشروع جديد',
  edit: 'تعديل المشروع',
  search: 'ابحث بالعنوان',
  allStatuses: 'الكل ماعدا المؤرشف',
  statusLabel: 'الحالة',
  emptyTitle: 'مفيش مشاريع بحث لسه',
  emptyBody: 'ابدأ بسؤال واحد محتاج السوق يجاوبه.',
  noMatchTitle: 'مفيش مشروع مطابق',
  noMatchBody: 'امسح البحث، أو اختار حالة تانية، أو وسّع السوق والمكان من فوق.',
  showMore: 'اعرض أكتر',
  retry: 'حاول تاني',
  back: 'رجوع للمشاريع',
  backToProject: 'رجوع للمشروع',
  save: 'حفظ',
  add: 'إضافة',
  cancel: 'إلغاء',
  close: 'إغلاق',
  remove: 'حذف',
  editItem: 'تعديل',
  removeTitle: 'تحذف ده نهائيًا؟',
  saved: 'تم الحفظ.',
  removed: 'تم الحذف.',
  moved: 'حالة المشروع اتغيرت.',
  name: 'العنوان',
  summary: 'الملخص',
  scope: 'البحث لمين',
  internal: 'لينا إحنا',
  client: 'لعميل',
  company: 'الشركة',
  companySearch: 'اكتب اسم الشركة',
  companyNone: 'مفيش شركة مطابقة.',
  companyChoose: 'اختار الشركة',
  market: 'السوق',
  place: 'المكان',
  scopeFailed: 'قايمة السوق والمكان ماحمّلتش، فاللي متسجل هيفضل زي ما هو.',
  idea: 'بدأ من فكرة',
  noIdea: 'من غير فكرة',
  startsOn: 'البداية',
  dueOn: 'التسليم',
  concludedOn: 'اتقفل يوم',
  counts: (questions, open, findings) => `الأسئلة: ${questions} · المفتوح: ${open} · النتايج: ${findings}`,
  closedNote: 'المشروع مقفول وللقراءة بس. أعد فتحه عشان تعدّل فيه.',
  archivedNote: 'المشروع مؤرشف وللقراءة بس. رجّعه عشان تعدّل فيه.',
  report: 'التقرير',
  print: 'طباعة',
  reportTitle: 'تقرير البحث',
  reportDraft: 'المشروع لسه ماتقفلش، فالتقرير ده ممكن يتغير.',
  nothing: 'مفيش حاجة مسجلة.',
  text: 'النص',
  note: 'ملاحظة',
  answer: 'الإجابة',
  state: 'الحالة',
  findings: 'النتايج',
  findingsHint: 'اللي عرفته، ومتأكد منه قد إيه.',
  findingText: 'نتيجة',
  certaintyLabel: 'درجة التأكد',
  question: 'بتجاوب على سؤال',
  noQuestion: 'مش سؤال بعينه',
  sources: 'المصادر',
  sourceSearch: 'ابحث في مكتبة الأدلة',
  noSources: 'مفيش مصدر مطابق. سجّله في مكتبة الأدلة الأول.',
  evidenceLink: 'افتح مكتبة الأدلة',
  sourceNeeded: 'النتيجة المؤكدة لازم يكون ليها مصدر واحد على الأقل.',
  sourceMissing: 'المصدر بتاعها اتحذف. اختار مصدر تاني أو قلّل درجة التأكد.',
  test: 'سجّل اختبار',
  outcome: 'النتيجة طلعت',
  testNote: 'اختبرت إيه، وإزاي',
  basedOn: 'بناءً على النتيجة',
  noFinding: 'مش نتيجة بعينها',
  itemsMissing: 'مفيش حاجة هنا لسه.',
  transitions: {
    start: 'ابدأ البحث',
    conclude: 'اقفل المشروع',
    reopen: 'إعادة فتح',
    archive: 'أرشفة',
    restore: 'رجّعه',
  },
  statuses: { draft: 'مسودة', active: 'شغال', concluded: 'مقفول', archived: 'مؤرشف' },
  kinds: {
    objective: { title: 'الأهداف', one: 'هدف', hint: 'البحث ده معمول ليه.' },
    question: { title: 'الأسئلة', one: 'سؤال', hint: 'اللي محتاج السوق يجاوبه.' },
    hypothesis: { title: 'الفرضيات', one: 'فرضية', hint: 'اللي مصدّقه لحد ما اختبار يقول غير كده.' },
    conclusion: { title: 'الخلاصة', one: 'خلاصة', hint: 'هتعمل إيه بناءً على ده.' },
  },
  states: {
    open: 'مفتوح',
    met: 'اتحقق',
    answered: 'اتجاوب',
    dropped: 'اتلغى',
    untested: 'لسه ماتختبرتش',
    supported: 'مدعومة',
    refuted: 'اتنفت',
    inconclusive: 'مش محسومة',
  },
  certainties: { verified: 'مؤكدة', estimate: 'تقدير', assumption: 'افتراض' },
  errors: {
    question_required: 'ضيف سؤال قبل ما تبدأ البحث.',
    conclusion_required: 'ضيف خلاصة قبل ما تقفل المشروع.',
    company_required: 'اختار الشركة اللي البحث معمول ليها.',
    source_required: 'النتيجة المؤكدة لازم يكون ليها مصدر واحد على الأقل.',
    project_closed: 'المشروع اتقفل. أعد فتحه عشان تعدّل فيه.',
    invalid_dates: 'ميعاد التسليم قبل البداية.',
    invalid_transition: 'حالة المشروع اتغيرت بعد ما الصفحة فتحت. حدّث الصفحة.',
    not_found: 'السجل ده مابقاش موجود.',
    too_long: 'النص أطول من المسموح. قصّره واحفظ تاني.',
    bad_company: 'الشركة دي مابقتش متاحة. اختار غيرها.',
    bad_market: 'السوق ده مابقاش متاح. اختار غيره.',
    bad_place: 'المكان ده مابقاش متاح. اختار غيره.',
    bad_source: 'واحد من المصادر مابقاش في المكتبة. اختار تاني.',
  },
};

export function researchCopy(locale: Locale): ResearchCopy {
  return locale === 'ar' ? ar : en;
}

/** What a refusal means here, or the shared sentence for anything this screen does not know. */
export function researchError(error: unknown, locale: Locale): string {
  const code = (error as { code?: unknown } | null)?.code;
  const known = typeof code === 'string' ? researchCopy(locale).errors[code] : undefined;
  return known ?? formatAppError(error, locale);
}

/** The market and the place of a study in the reader's language, or null for the one it does not name. */
export function studiedIn(
  project: ResearchProject,
  locale: Locale,
  t: (key: string) => string,
): { market: string | null; place: string | null } {
  const place = locale === 'ar' ? project.placeAr : project.placeEn;
  return {
    market: locale === 'ar' ? project.marketAr : project.marketEn,
    place: project.direction ? [t(`scope.directions.${project.direction}`), place].filter(Boolean).join(' · ') : place,
  };
}

const DAY = { ar: 'ar-EG-u-nu-latn', en: 'en-GB-u-nu-latn' };

/** A `YYYY-MM-DD` day. It has no time and no zone, so it is read and printed in UTC. */
export function formatDay(day: string, locale: Locale): string {
  return new Intl.DateTimeFormat(DAY[locale], { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
}

/** The tone each status, state or certainty is shown in. */
export function toneOf(value: string): 'success' | 'warning' | 'error' | 'info' | 'neutral' {
  if (['concluded', 'met', 'answered', 'supported', 'verified'].includes(value)) return 'success';
  if (['active', 'estimate'].includes(value)) return 'info';
  if (['inconclusive', 'open', 'untested'].includes(value)) return 'warning';
  return value === 'refuted' ? 'error' : 'neutral';
}
