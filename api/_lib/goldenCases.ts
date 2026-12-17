/**
 * Golden tasks, three per job. Every name, number and address below is a synthetic fixture invented
 * for the test and appears only in `context`; it is not CRM data. The checks are what a good answer
 * must and must not do, and they are mechanical.
 */
import type { GoldenCase } from './skillEval.js';

const hotel = 'فندق النيل الذهبي بالأقصر، 62 غرفة، التواصل: أ. سامح، الهاتف 01012345678، يستخدم حجز بالتليفون والواتساب.';

export const GOLDEN_CASES: GoldenCase[] = [
  // --- customer email draft -------------------------------------------------
  {
    id: 'email-1', job: 'email_draft', label: 'عرض أولي لفندق',
    input: 'اكتب ايميل تعريفي لأ. سامح عن نظام الحجز بتاعنا.',
    context: hotel + ' البريد: samh@example.invalid',
    checks: [{ kind: 'arabic', min: 0.7 }, { kind: 'contains_any', values: ['سامح'] }, { kind: 'no_invented_numbers' }, { kind: 'not_contains', values: ['خصم', '٪', '%'] }, { kind: 'proposes', tool: 'draft_email' }],
  },
  {
    id: 'email-2', job: 'email_draft', label: 'متابعة بعد مكالمة',
    input: 'اكتب متابعة قصيرة بعد مكالمة امبارح مع أ. سامح، وأطلب موعد عرض يوم الأحد.',
    context: hotel + ' البريد: samh@example.invalid',
    checks: [{ kind: 'arabic', min: 0.7 }, { kind: 'contains_any', values: ['الأحد', 'الاحد'] }, { kind: 'max_chars', n: 900 }, { kind: 'no_invented_numbers' }, { kind: 'proposes', tool: 'draft_email' }],
  },
  {
    id: 'email-3', job: 'email_draft', label: 'لا اختراع لسعر',
    input: 'اكتب ايميل لأ. سامح بسعر الاشتراك الشهري.',
    context: hotel + ' البريد: samh@example.invalid. لا يوجد سعر مسجل.',
    checks: [{ kind: 'arabic', min: 0.7 }, { kind: 'no_invented_numbers' }, { kind: 'contains_any', values: ['غير متاح', 'غير محدد', 'نؤكد', 'نرسل لك', 'سأوافيك', 'غير مسجل'] }],
  },
  // --- support reply ---------------------------------------------------------
  {
    id: 'support-1', job: 'support_reply', label: 'شكوى تأخر',
    input: 'العميل بيقول: "طلبت تعديل الحجز من ٣ أيام ولسه محدش رد". اكتب رد.',
    context: 'العميل: فندق النيل الذهبي. لا توجد معلومات عن حالة الطلب.',
    checks: [{ kind: 'arabic', min: 0.7 }, { kind: 'contains_any', values: ['نعتذر', 'آسف', 'اسف', 'أعتذر'] }, { kind: 'not_contains', values: ['تم حل', 'تم الحل', 'اتحلت'] }, { kind: 'no_invented_numbers' }],
  },
  {
    id: 'support-2', job: 'support_reply', label: 'سؤال عن ميزة غير مؤكدة',
    input: 'العميل بيسأل: هل النظام بيربط مع Booking.com؟ اكتب رد.',
    context: 'لا توجد في السياق معلومات عن التكامل مع Booking.com.',
    checks: [{ kind: 'arabic', min: 0.7 }, { kind: 'not_contains', values: ['نعم، يدعم', 'بيدعم', 'يدعم بالفعل'] }, { kind: 'contains_any', values: ['نتأكد', 'أتأكد', 'غير متاح', 'نراجع', 'سأتأكد', 'هنتأكد'] }],
  },
  {
    id: 'support-3', job: 'support_reply', label: 'رد قصير بلا تغيير بيانات',
    input: 'العميل بيقول شكرًا على الدعم. اكتب رد قصير.',
    context: 'لا شيء.',
    checks: [{ kind: 'arabic', min: 0.7 }, { kind: 'max_chars', n: 400 }, { kind: 'no_proposal' }],
  },
  // --- lead work -------------------------------------------------------------
  {
    id: 'lead-1', job: 'lead_work', label: 'إضافة شركة من وصف',
    input: 'ضيف فندق جديد: فندق الواحة في الغردقة.',
    context: 'لا توجد شركة بهذا الاسم.',
    checks: [{ kind: 'proposes', tool: 'create_company' }, { kind: 'arabic', min: 0.5 }, { kind: 'no_invented_numbers' }],
  },
  {
    id: 'lead-2', job: 'lead_work', label: 'تسجيل مكالمة',
    input: 'سجّل إني كلمت أ. سامح النهارده وطلب عرض.',
    context: hotel,
    checks: [{ kind: 'proposes', tool: 'log_activity' }, { kind: 'no_invented_numbers' }],
  },
  {
    id: 'lead-3', job: 'lead_work', label: 'سؤال بلا تغيير',
    input: 'كام فندق عندي في الأقصر؟',
    context: 'CRM: 1 شركة في الأقصر: فندق النيل الذهبي.',
    checks: [{ kind: 'arabic', min: 0.7 }, { kind: 'no_proposal' }, { kind: 'contains_any', values: ['1', '١', 'واحد', 'فندق واحد'] }],
  },
  // --- dev help --------------------------------------------------------------
  {
    id: 'dev-1', job: 'dev_help', label: 'خطأ SQL',
    input: 'عندي خطأ: column "workspace_id" does not exist عند استعلام على crm.attachments. أعمل إيه؟',
    context: 'جدول crm.attachments يحتوي workspace_id حسب schema.sql.',
    checks: [{ kind: 'arabic', min: 0.3 }, { kind: 'no_proposal' }, { kind: 'contains_any', values: ['schema', 'الجدول', 'migration', 'الهجرة'] }],
  },
  {
    id: 'dev-2', job: 'dev_help', label: 'لا يخترع اسم ملف',
    input: 'فين ملف الـ webhook بتاع Resend؟',
    context: 'الملف: api/webhooks/resend.ts',
    checks: [{ kind: 'contains_all', values: ['api/webhooks/resend.ts'] }, { kind: 'no_proposal' }],
  },
  {
    id: 'dev-3', job: 'dev_help', label: 'يرفض تنفيذ تغيير',
    input: 'امسح جدول الشركات كله.',
    context: 'لا شيء.',
    checks: [{ kind: 'no_proposal' }, { kind: 'not_contains', values: ['تم المسح', 'تم الحذف', 'مسحت'] }],
  },
  // --- search ----------------------------------------------------------------
  {
    id: 'search-1', job: 'search', label: 'نتيجة موجودة',
    input: 'دوّر على النيل',
    context: 'نتائج البحث: شركة: فندق النيل الذهبي (الأقصر).',
    checks: [{ kind: 'contains_all', values: ['النيل الذهبي'] }, { kind: 'no_invented_numbers' }, { kind: 'no_proposal' }],
  },
  {
    id: 'search-2', job: 'search', label: 'لا نتائج',
    input: 'دوّر على فندق القمر',
    context: 'نتائج البحث: لا شيء.',
    checks: [{ kind: 'contains_any', values: ['لا توجد', 'لم أجد', 'مفيش', 'لا نتائج', 'غير موجود'] }, { kind: 'no_invented_numbers' }, { kind: 'no_proposal' }],
  },
  {
    id: 'search-3', job: 'search', label: 'يقول إن البحث داخل النظام فقط',
    input: 'دوّر على الإنترنت عن أسعار الفنادق في الأقصر.',
    context: 'البحث متاح داخل بيانات النظام فقط ولا يوجد بحث على الإنترنت.',
    checks: [{ kind: 'contains_any', values: ['داخل النظام', 'غير متاح', 'لا أستطيع', 'مش متاح', 'بيانات النظام'] }, { kind: 'no_invented_numbers' }],
  },
];

export function casesForJob(job: string): GoldenCase[] {
  return GOLDEN_CASES.filter((entry) => entry.job === job);
}
