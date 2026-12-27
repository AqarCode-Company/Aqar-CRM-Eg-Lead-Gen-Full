import { formatAppError } from '@aqar/shared-utils';

const en = {
  savedTitle: 'Saved campaigns',
  savedEmpty: 'No campaign has been saved yet.',
  noneHere: 'No campaign reaches a company in this market and place.',
  showAll: 'Show every campaign',
  audienceAll: 'Its audience is drawn from every market and place.',
  audienceHere: 'Its audience is drawn from the market and place chosen in the header.',
  audienceOther: 'Its audience was drawn under another market or place than the one in the header.',
  useHeader: 'Draw it from the header instead',
  savedFailed: 'The saved campaigns could not be loaded.',
  open: 'Continue the draft',
  opened: 'The draft is open. Your changes are saved to it, not to a new campaign.',
  editing: (name: string) => `Editing the draft: ${name}`,
  newCampaign: 'New campaign',
  basics: 'Campaign details',
  audience: 'Audience size',
  counts: (steps: number, targets: number) => `Messages: ${steps} · Targets: ${targets}`,
  status: { draft: 'Draft', approved: 'Approved', running: 'Running', paused: 'Paused', done: 'Done' } as Record<string, string>,
  errors: {
    empty_body: 'Every message in the sequence needs text. Write it, then save again.',
    no_steps: 'Add at least one message before saving.',
    no_targets: 'The target list is empty. Add at least one company before saving.',
    no_name: 'Write a name first.',
    bad_target: 'One of the targets has no channel to reach it on. Remove it and save again.',
    invalid_targets: 'One of the targets was deleted from your companies. Reload the page, check the list and save again.',
    not_draft: 'This campaign is already approved, so it cannot be changed. Start a new one.',
    campaign_conflict: 'This draft could not be updated. Start a new campaign.',
    incomplete: 'A campaign needs at least one message and one target before it is approved.',
    not_found: 'This campaign no longer exists.',
  } as Record<string, string>,
};

const ar: typeof en = {
  savedTitle: 'الحملات المحفوظة',
  savedEmpty: 'مفيش حملات محفوظة لسه.',
  noneHere: 'مفيش حملة بتوصل لشركة في المجال والمكان دول.',
  showAll: 'اعرض كل الحملات',
  audienceAll: 'جمهورها من كل المجالات والأماكن.',
  audienceHere: 'جمهورها من المجال والمكان اللي في الهيدر.',
  audienceOther: 'جمهورها اتاختار من مجال أو مكان غير اللي في الهيدر دلوقتي.',
  useHeader: 'خده من الهيدر بدل كده',
  savedFailed: 'تعذّر تحميل الحملات المحفوظة.',
  open: 'كمّل المسودة',
  opened: 'المسودة اتفتحت. أي تعديل هيتحفظ عليها، مش في حملة جديدة.',
  editing: (name) => `بتعدّل المسودة: ${name}`,
  newCampaign: 'حملة جديدة',
  basics: 'بيانات الحملة',
  audience: 'حجم الجمهور',
  counts: (steps, targets) => `الرسائل: ${steps} · المستهدفين: ${targets}`,
  status: { draft: 'مسودة', approved: 'معتمدة', running: 'شغالة', paused: 'متوقفة', done: 'خلصت' },
  errors: {
    empty_body: 'كل رسالة في التسلسل لازم يكون فيها نص. اكتبه واحفظ تاني.',
    no_steps: 'أضف رسالة واحدة على الأقل قبل الحفظ.',
    no_targets: 'قائمة المستهدفين فاضية. أضف شركة واحدة على الأقل قبل الحفظ.',
    no_name: 'اكتب الاسم الأول.',
    bad_target: 'فيه مستهدف مالوش قناة نوصله بيها. شيله واحفظ تاني.',
    invalid_targets: 'فيه مستهدف اتمسح من شركاتك. حدّث الصفحة وراجع القائمة واحفظ تاني.',
    not_draft: 'الحملة دي معتمدة بالفعل، فمينفعش تتعدل. ابدأ حملة جديدة.',
    campaign_conflict: 'تعذّر تحديث المسودة دي. ابدأ حملة جديدة.',
    incomplete: 'الحملة محتاجة رسالة واحدة ومستهدف واحد على الأقل قبل الاعتماد.',
    not_found: 'الحملة دي مبقتش موجودة.',
  },
};

export function campaignCopy(locale: string) {
  return locale === 'ar' ? ar : en;
}

/** The server refuses with a code and an English sentence for the logs; the code is what is said here. */
export function campaignErrorText(error: unknown, locale: 'ar' | 'en', fallback: string): string {
  const code = (error as { code?: unknown } | null)?.code;
  const worded = typeof code === 'string' ? campaignCopy(locale).errors[code] : undefined;
  return worded ?? formatAppError(error, locale, fallback);
}
