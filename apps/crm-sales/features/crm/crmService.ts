import { callApi, type DocumentData } from '@aqar/api-client';
import { normalizeArabicText } from '@aqar/shared-utils';
import { toDate } from './firestoreHelpers';
import type { Contact } from './types';

/**
 * The CRM data layer for the ported routes.
 *
 * It speaks the same Firestore-shaped client the rest of the app uses, so reads go through the
 * authenticated, workspace-scoped API; the server derives the workspace from the token and the
 * ownerId argument is only kept for call-site compatibility.
 */

function mapContact(id: string, d: DocumentData): Contact {
  return {
    id,
    ownerId: String(d.ownerId),
    companyId: String(d.companyId),
    fullName: String(d.fullName ?? ''),
    jobTitle: d.jobTitle ?? null,
    phone: d.phone ?? null,
    phoneE164: d.phoneE164 ?? null,
    email: d.email ?? null,
    hasWhatsapp: Boolean(d.hasWhatsapp),
    preferredLanguage: d.preferredLanguage === 'en' ? 'en' : 'ar',
    isPrimary: Boolean(d.isPrimary),
    notes: d.notes ?? null,
    isDeleted: Boolean(d.isDeleted),
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt),
  };
}

export interface ContactsPageParams {
  page: number;
  pageSize: number;
  search: string;
  langFilter: '' | 'ar' | 'en';
  whatsappOnly: boolean;
  primaryOnly: boolean;
  sortBy: 'updatedAt' | 'fullName' | 'companyName' | 'jobTitle';
  sortDir: 'asc' | 'desc';
  cursor?: { sortValue: string | null; id: string } | null;
}

export interface ContactsPageResult {
  items: Contact[];
  companyNames: Record<string, string>;
  totalCount: number;
  hasMore: boolean;
  nextCursor: { sortValue: string | null; id: string } | null;
}

export async function listContactsPage(
  ownerId: string,
  filters: ContactsPageParams,
  signal?: AbortSignal,
): Promise<ContactsPageResult> {
  void ownerId;
  const result = await callApi<{
    items: Array<{ id: string; data: DocumentData; companyName: string }>;
    totalCount: number;
    hasMore: boolean;
    nextCursor: { sortValue: string | null; id: string } | null;
  }>('contacts-page', {
    ...filters,
    search: normalizeArabicText(filters.search),
  }, signal);
  const companyNames: Record<string, string> = {};
  const items = result.items.map((item) => {
    if (item.companyName) companyNames[String(item.data.companyId ?? '')] = item.companyName;
    return mapContact(item.id, item.data);
  });
  return {
    items,
    companyNames,
    totalCount: Number(result.totalCount ?? 0),
    hasMore: Boolean(result.hasMore),
    nextCursor: result.nextCursor ?? null,
  };
}
