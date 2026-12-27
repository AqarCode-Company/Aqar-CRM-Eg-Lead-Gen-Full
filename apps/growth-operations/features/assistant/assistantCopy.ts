const en = {
  chatTitle: 'Chat',
  you: 'You',
  assistant: 'Assistant',
  proposalsTitle: 'Proposals waiting for you',
  proposalsBody: 'Changes suggested in the chat and by the jobs. Nothing is written before you approve it.',
  proposalsEmpty: 'No proposal is waiting for you.',
  proposalsFailed: 'The proposals could not be loaded.',
  applyAgain: 'Write the change again',
  manual: 'Approved. This kind of proposal is carried out by hand, from its own screen.',
  approveLabel: (summary: string) => `Approve: ${summary}`,
  rejectLabel: (summary: string) => `Reject: ${summary}`,
  from: 'Now',
  to: 'After approval',
  empty: 'empty',
  source: 'Source',
  noVerifiedModel: 'No checked model yet. Check a model from the providers card, then choose it here.',
  rateLimited: 'The model has no requests left for now. Wait for the reset or choose another model.',
  fields: {
    nameAr: 'Name', phone: 'Phone', email: 'Email', website: 'Website', notes: 'Notes', city: 'City', name: 'Name', title: 'Title',
    value: 'Value', to: 'To', subject: 'Subject', body: 'Text', summary: 'Summary', type: 'Type', dueAt: 'Due', dueDate: 'Due', text: 'Text',
  } as Record<string, string>,
  jobs: {
    email_draft: 'Customer email draft',
    support_reply: 'Support reply',
    lead_work: 'Lead work',
    dev_help: 'Development help',
    search: 'Search',
  },
};

const ar: typeof en = {
  chatTitle: 'المحادثة',
  you: 'انت',
  assistant: 'المساعد',
  proposalsTitle: 'اقتراحات مستنية قرارك',
  proposalsBody: 'تعديلات اقترحها المساعد في المحادثة أو من المهام. مفيش حاجة بتتكتب قبل ما تعتمدها.',
  proposalsEmpty: 'مفيش اقتراحات مستنياك.',
  proposalsFailed: 'تعذّر تحميل الاقتراحات.',
  applyAgain: 'اكتب التعديل تاني',
  manual: 'اتعتمد. النوع ده من الاقتراحات بيتنفّذ بإيدك من الشاشة بتاعته.',
  approveLabel: (summary) => `اعتماد: ${summary}`,
  rejectLabel: (summary) => `رفض: ${summary}`,
  from: 'دلوقتي',
  to: 'بعد الاعتماد',
  empty: 'فاضي',
  source: 'المصدر',
  noVerifiedModel: 'مفيش موديل متحقق منه لسه. اتحقق من موديل من كارت المزوّدين، وبعدها اختاره هنا.',
  rateLimited: 'طلبات الموديل خلصت دلوقتي. استنى معاد التجديد أو اختار موديل تاني.',
  fields: {
    nameAr: 'الاسم', phone: 'التليفون', email: 'الإيميل', website: 'الموقع', notes: 'ملاحظات', city: 'المدينة', name: 'الاسم', title: 'العنوان',
    value: 'القيمة', to: 'إلى', subject: 'الموضوع', body: 'النص', summary: 'الملخص', type: 'النوع', dueAt: 'الميعاد', dueDate: 'الميعاد', text: 'النص',
  },
  jobs: {
    email_draft: 'مسودة رسالة لعميل',
    support_reply: 'رد دعم',
    lead_work: 'عمل على العملاء المحتملين',
    dev_help: 'مساعدة تطويرية',
    search: 'بحث داخل النظام',
  },
};

export function assistantCopy(locale: string) {
  return locale === 'ar' ? ar : en;
}

/** The server refuses with a code; an unknown one gets the plain sentence rather than its English. */
export function applyErrorText(t: (key: string) => string, code: string | null | undefined): string {
  const key = `assistant.applyError.${code ?? 'generic'}`;
  const text = t(key);
  return text === key ? t('assistant.applyError.generic') : text;
}
