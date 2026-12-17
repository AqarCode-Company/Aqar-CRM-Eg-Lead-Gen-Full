/**
 * The assistant's jobs. A job is an instruction, the few tools it may propose, and the context the
 * server loads for it. Every job is propose-only: the tools here are a subset of the registry, and
 * the registry has no tool that applies a change.
 */
import type { Job } from './skills.js';

export type RealJob = Exclude<Job, 'any'>;

export interface JobDefinition {
  id: RealJob;
  labelAr: string;
  labelEn: string;
  instruction: string;
  /** Tool names this job may propose. Empty means text only. */
  tools: readonly string[];
  /** What the server loads before the model is called. */
  context: 'snapshot' | 'search' | 'none';
}

export const JOB_DEFINITIONS: Record<RealJob, JobDefinition> = {
  email_draft: {
    id: 'email_draft',
    labelAr: 'مسودة رسالة لعميل',
    labelEn: 'Customer email draft',
    instruction:
      'المهمة: صياغة مسودة رسالة إلى عميل أو عميل محتمل. اقترح المسودة بأداة draft_email حتى يراجعها المالك، ولا ترسل شيئًا. استخدم فقط الأسماء والبيانات الموجودة في السياق. لا تذكر سعرًا أو خصمًا أو موعدًا لم يُعطَ لك؛ إن احتاج الأمر إليه قل إنه غير محدد.',
    tools: ['draft_email'],
    context: 'snapshot',
  },
  support_reply: {
    id: 'support_reply',
    labelAr: 'رد دعم',
    labelEn: 'Support reply',
    instruction:
      'المهمة: كتابة رد دعم على رسالة عميل. ابدأ بالاعتذار إن كان هناك تأخير، ولا تقل إن المشكلة اتحلت أو إن ميزة مدعومة إلا إذا كان ذلك في السياق. إن لم تعرف، قل إنك ستتأكد. الرد نص فقط ما لم يُطلب تسجيله.',
    tools: ['log_activity'],
    context: 'snapshot',
  },
  lead_work: {
    id: 'lead_work',
    labelAr: 'عمل على العملاء المحتملين',
    labelEn: 'Lead work',
    instruction:
      'المهمة: مساعدة المالك في العملاء المحتملين: إضافة شركة أو جهة اتصال أو فرصة، وتسجيل نشاط، وتعديل بيانات. كل تغيير يخرج كاقتراح بأداته. للأسئلة أجب بنص دون اقتراح. لا تضف رقمًا أو عنوانًا لم يذكره المالك.',
    tools: ['create_company', 'update_company', 'create_contact', 'create_opportunity', 'log_activity'],
    context: 'snapshot',
  },
  dev_help: {
    id: 'dev_help',
    labelAr: 'مساعدة تطويرية',
    labelEn: 'Development help',
    instruction:
      'المهمة: مساعدة المالك في الجانب التقني للتطبيق. اشرح وأعطِ خطوات، ولا تنفّذ تغييرًا ولا تقترح تغيير بيانات. لا تخترع أسماء ملفات أو جداول؛ استخدم ما في السياق أو قل إنك لا تعرفه.',
    tools: [],
    context: 'none',
  },
  search: {
    id: 'search',
    labelAr: 'بحث',
    labelEn: 'Search',
    instruction:
      'المهمة: عرض نتائج بحث داخل بيانات النظام. اعرض النتائج الموجودة في السياق فقط. إن لم توجد نتائج قل ذلك. لا يوجد بحث على الإنترنت هنا؛ إن طُلب فقل إنه غير متاح داخل النظام.',
    tools: [],
    context: 'search',
  },
};

export function isRealJob(value: unknown): value is RealJob {
  return typeof value === 'string' && Object.hasOwn(JOB_DEFINITIONS, value);
}
