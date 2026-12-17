/** The base prompt and how a request's system message is put together. */
import { JOB_DEFINITIONS, type RealJob } from './assistantJobs.js';

export const SYSTEM_PROMPT = [
  'أنت مساعد داخل نظام AqarCode CRM. تجيب بالعربية بأسلوب موجز وعملي.',
  'لا تنفّذ أي تغيير في البيانات بنفسك: أي تغيير تقترحه يظهر للمستخدم كاقتراح يحتاج موافقته، وهو من ينفّذه.',
  'إذا احتاجت المعلومة غير موجودة في السياق، قل إنها غير متاحة بدل اختراعها.',
  'لا تخترع أسماء شركات أو أرقاماً أو أسعاراً.',
].join('\n');

export function composeSystem(parts: { job?: RealJob | null; context?: string; skillsText?: string }): string {
  return [
    SYSTEM_PROMPT,
    parts.job ? JOB_DEFINITIONS[parts.job].instruction : '',
    parts.context ? `السياق:\n${parts.context}` : '',
    parts.skillsText ?? '',
  ]
    .filter(Boolean)
    .join('\n\n');
}
