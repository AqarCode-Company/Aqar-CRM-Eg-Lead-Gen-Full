import { callApi } from '@aqar/api-client';
import type { Locale } from '@aqar/i18n';

export type AutomaticKind = 'calendars' | 'posts' | 'extractions';
export const AUTOMATIC_KINDS: AutomaticKind[] = ['calendars', 'posts', 'extractions'];

export interface AutomaticSummary {
  total: number;
  failed: number;
  /** Past its turn, or taken and never finished. */
  late: number;
  lastSuccessAt: string | null;
  nextAt: string | null;
}

export interface AutomaticProblem {
  kind: AutomaticKind;
  id: string;
  name: string | null;
  error: string | null;
  at: string;
  retryAt: string | null;
}

export type AutomationMonitor = Record<AutomaticKind, AutomaticSummary> & {
  problems: AutomaticProblem[];
  hasMore: boolean;
};

/** Reads what the scheduled work recorded. It never starts or retries anything. */
export function fetchAutomationMonitor(): Promise<AutomationMonitor> {
  return callApi('automation-monitor', {});
}

const en = {
  kinds: {
    calendars: { title: 'Calendar sync', total: 'Connected calendars', href: '/channels' },
    posts: { title: 'Scheduled posts', total: 'Waiting to publish', href: '/social' },
    extractions: { title: 'Site extraction', total: 'Open runs', href: '/jobs' },
  } as Record<AutomaticKind, { title: string; total: string; href: string }>,
  failed: 'Failed',
  late: 'Late or stuck',
  lastSuccess: (date: string) => `Last success: ${date}`,
  never: 'No success recorded yet',
  next: (date: string) => `Next due: ${date}`,
  problems: 'What failed',
  noProblems: 'Nothing has failed.',
  retry: (date: string) => `Tried again on its own from ${date}`,
  noReason: 'No reason was recorded.',
  more: 'Only the latest 50 failures are shown.',
  open: 'Open',
};

const ar: typeof en = {
  kinds: {
    calendars: { title: 'مزامنة التقويمات', total: 'تقويمات متوصلة', href: '/channels' },
    posts: { title: 'المنشورات المجدولة', total: 'مستنية النشر', href: '/social' },
    extractions: { title: 'استخراج بيانات المواقع', total: 'عمليات مفتوحة', href: '/jobs' },
  },
  failed: 'فشل',
  late: 'متأخر أو واقف',
  lastSuccess: (date) => `آخر مرة نجح: ${date}`,
  never: 'لسه مفيش نجاح متسجل',
  next: (date) => `الميعاد الجاي: ${date}`,
  problems: 'اللي فشل',
  noProblems: 'مفيش حاجة فشلت.',
  retry: (date) => `هيتجرب تاني لوحده من ${date}`,
  noReason: 'مفيش سبب متسجل.',
  more: 'ظاهر آخر 50 مشكلة بس.',
  open: 'افتح',
};

export function automaticCopy(locale: Locale): typeof en {
  return locale === 'ar' ? ar : en;
}
