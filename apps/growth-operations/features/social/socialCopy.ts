import { socialErrorCode, socialErrorText } from './socialErrors';

const en = {
  accountExample: 'Dahab Hotel',
  schedule: 'Schedule publishing',
  scheduled: (when: string) => `The post is scheduled. It is published on ${when}.`,
  goesOut: (when: string) => `Published on ${when}`,
  stop: 'Stop publishing',
  stopped: 'Publishing is stopped. The post is back on the approval tab: save it again there, then approve it.',
  past: 'The time on this post has already passed. Open the post, pick a later date, save it, then schedule it.',
  notConnected: 'The account is not connected yet. Connect it on the accounts tab before scheduling, so the post can be published.',
  noMedia: 'This post has no picture or video link yet. Add it before its time, or publishing will fail.',
  monthExists: 'This month is already planned for this account, so it is open below.',
  writeStopped: (failed: number, reason: string) => `Writing stopped with ${failed} posts still empty. ${reason}`,
  codes: {
    no_model: 'No model is ready to write with. Add a provider and check a model on the assistant page, then try again.',
    published: 'This post is already published, so it cannot be changed.',
    publishing: 'This post is being published right now, so it cannot be changed.',
    post_changed: 'The post changed while you were editing it. Open the month again, then edit it.',
    bad_date: 'The date is not valid.',
    bad_time: 'The time is not valid.',
    not_rejected: 'This post cannot be stopped now. Reload to see its state.',
    empty_plan: 'This month has no days to plan. Pick another month.',
  } as Record<string, string>,
  model: 'The model did not answer. Check the provider on the assistant page, then try again.',
  content: 'The model answered with a text that does not follow the rules of the post. Try again, or write the post yourself.',
  postFailed: 'The last attempt on this post failed. Open it, check it, then try again.',
};

const ar: typeof en = {
  accountExample: 'فندق الدهب',
  schedule: 'جدول النشر',
  scheduled: (when) => `البوست اتجدول، وهيتنشر ${when}.`,
  goesOut: (when) => `هيتنشر ${when}`,
  stop: 'وقف النشر',
  stopped: 'النشر اتوقف. البوست رجع لتبويب الاعتماد: احفظه هناك تاني وبعدها اعتمده.',
  past: 'معاد البوست ده فات. افتح البوست واختار تاريخ جاي واحفظه، وبعدها جدوله.',
  notConnected: 'الحساب لسه مش مربوط. اربطه من تبويب الحسابات قبل الجدولة عشان البوست يقدر يتنشر.',
  noMedia: 'البوست ده لسه مالوش رابط صورة أو فيديو. ضيفه قبل معاده، وإلا النشر هيفشل.',
  monthExists: 'الشهر ده متخطط بالفعل للحساب ده، وفتحناه لك تحت.',
  writeStopped: (failed, reason) => `الكتابة وقفت، ولسه فيه بوستات فاضية عددها ${failed}. ${reason}`,
  codes: {
    no_model: 'مفيش موديل جاهز للكتابة. ضيف مزوّد واتحقق من موديل في صفحة المساعد، وجرّب تاني.',
    published: 'البوست ده اتنشر بالفعل، فمينفعش يتعدل.',
    publishing: 'البوست ده بيتنشر دلوقتي، فمينفعش يتعدل.',
    post_changed: 'البوست اتغيّر وانت بتعدّله. افتح الشهر تاني وعدّل عليه.',
    bad_date: 'التاريخ غير صالح.',
    bad_time: 'الساعة غير صالحة.',
    not_rejected: 'البوست ده مينفعش يتوقف دلوقتي. حدّث الصفحة عشان تشوف حالته.',
    empty_plan: 'الشهر ده مفيهوش أيام تتخطط. اختار شهر تاني.',
  },
  model: 'الموديل ماردّش. راجع المزوّد في صفحة المساعد وجرّب تاني.',
  content: 'الموديل رجّع نص مخالف لقواعد البوست. جرّب تاني أو اكتب البوست بنفسك.',
  postFailed: 'آخر محاولة على البوست ده فشلت. افتحه وراجعه وجرّب تاني.',
};

export function socialCopy(locale: string) {
  return locale === 'ar' ? ar : en;
}

/** The codes this file words, and the shared social dictionary for the rest. */
export function socialScreenError(t: (path: string) => string, locale: string, error: unknown): string {
  const code = socialErrorCode(error);
  return (code && socialCopy(locale).codes[code]) || socialErrorText(t, error);
}

/** Why a post was not written: the provider did not answer, or its answer was refused. */
export function writeFailureText(code: string | undefined, locale: string): string {
  const copy = socialCopy(locale);
  return code === undefined || code === 'model' ? copy.model : copy.content;
}

/** The refusals the writer stores on a post, as `code: English sentence`. */
const CONTENT_CODES = new Set([
  'not_json', 'not_object', 'no_caption', 'wrong_pain', 'invented_pain', 'no_design', 'no_video', 'invented_number', 'invalid',
]);

/** What a post's stored error says to the owner. A reason he wrote himself is shown as he wrote it. */
export function postErrorText(stored: string, locale: string): string {
  const copy = socialCopy(locale);
  if (/[\u0600-\u06FF]/.test(stored)) return stored;
  if (CONTENT_CODES.has(stored.split(':')[0] ?? '')) return copy.content;
  return copy.postFailed;
}
