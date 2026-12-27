import { callApi } from '@aqar/api-client';
import type { Locale } from '@aqar/i18n';

export type MessageStatus = 'queued' | 'claimed' | 'sent' | 'failed' | 'skipped';
export const MESSAGE_STATUSES: MessageStatus[] = ['queued', 'claimed', 'sent', 'failed', 'skipped'];

export interface OutgoingMessage {
  id: string;
  channel: string;
  address: string;
  subject: string | null;
  status: MessageStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  claimedAt: string | null;
  campaignName: string | null;
}

export interface OutgoingMonitor {
  messages: OutgoingMessage[];
  hasMore: boolean;
  counts: Record<MessageStatus, number>;
  /** Messages the sending agent took and never answered for. */
  stalled: number;
  oldestQueuedAt: string | null;
  pausedDomains: Array<{ domain: string; softBounces: number; pausedAt: string; pauseReason: string | null }>;
  suppressedAddresses: number;
}

/** Reads the outgoing queue. It never claims or sends anything. */
export function fetchOutgoingMonitor(status: MessageStatus | '', limit: number): Promise<OutgoingMonitor> {
  return callApi('comms-monitor', { status, limit });
}

const en = {
  statusLabel: 'Status',
  all: 'All statuses',
  statuses: { queued: 'Waiting', claimed: 'Sending', sent: 'Sent', failed: 'Failed', skipped: 'Skipped' } as Record<MessageStatus, string>,
  channels: { email: 'Email', whatsapp: 'WhatsApp', call: 'Call' } as Record<string, string>,
  oldest: (date: string) => `The oldest waiting message has been in the queue since ${date}.`,
  stalled: (count: string) => `Taken by the sending agent with no result for over 20 minutes: ${count}. They go back to the queue the next time the agent asks for work.`,
  suppressed: (count: string) => `Addresses that are never written to again: ${count}`,
  pausedTitle: 'Paused email domains',
  pausedSince: (date: string) => `Paused since ${date}`,
  softBounces: 'Repeated bounces',
  empty: 'No outgoing message yet',
  emptyBody: 'A campaign puts its messages here when it runs.',
  noMatch: 'No message has this status',
  to: 'To',
  message: 'Message',
  attempts: 'Attempts',
  created: 'Queued',
  status: 'Status',
  noSubject: 'No subject',
  showMore: 'Show more',
};

const ar: typeof en = {
  statusLabel: 'الحالة',
  all: 'كل الحالات',
  statuses: { queued: 'مستنية', claimed: 'بتتبعت', sent: 'اتبعتت', failed: 'فشلت', skipped: 'اتخطت' },
  channels: { email: 'إيميل', whatsapp: 'واتساب', call: 'مكالمة' },
  oldest: (date) => `أقدم رسالة مستنية في الطابور من ${date}.`,
  stalled: (count) => `رسايل برنامج الإرسال أخدها ومردش بنتيجة من أكتر من 20 دقيقة: ${count}. هترجع للطابور أول ما يطلب شغل تاني.`,
  suppressed: (count) => `عناوين مابقاش يتبعت لها: ${count}`,
  pausedTitle: 'دومينات الإيميل الموقوفة',
  pausedSince: (date) => `موقوف من ${date}`,
  softBounces: 'رسايل ارتدت أكتر من مرة',
  empty: 'مفيش رسايل طالعة لسه',
  emptyBody: 'الحملة بتحط رسايلها هنا لما تشتغل.',
  noMatch: 'مفيش رسايل بالحالة دي',
  to: 'إلى',
  message: 'الرسالة',
  attempts: 'المحاولات',
  created: 'دخلت الطابور',
  status: 'الحالة',
  noSubject: 'من غير عنوان',
  showMore: 'اعرض أكتر',
};

export function outgoingCopy(locale: Locale): typeof en {
  return locale === 'ar' ? ar : en;
}
