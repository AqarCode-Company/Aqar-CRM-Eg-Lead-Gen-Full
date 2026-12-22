import {
  callApi,
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  writeBatch,
  type DbHandle,
  type DocumentData,
} from '@aqar/api-client';
import { normalizeArabicText } from '@aqar/shared-utils';
import { makeId, toDate } from './firestoreHelpers';
import { enqueueAuditLog } from './auditService';
import type { Activity, Contact } from './types';

/**
 * The CRM data layer for the ported routes.
 *
 * It speaks the same Firestore-shaped client the rest of the app uses, so reads and writes go
 * through the authenticated, workspace-scoped API; the server derives the workspace from the
 * token and the ownerId argument is only kept for call-site compatibility.
 */

const db: DbHandle = { kind: 'postgres-api' };

function col(ownerId: string, name: string) {
  return collection(db, 'workspaces', ownerId, name);
}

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

function mapActivity(id: string, d: DocumentData): Activity {
  return {
    id,
    ownerId: String(d.ownerId),
    companyId: String(d.companyId),
    companyName: String(d.companyName ?? ''),
    contactId: d.contactId ?? null,
    opportunityId: d.opportunityId ?? null,
    type: d.type,
    summary: String(d.summary ?? ''),
    outcome: d.outcome ?? null,
    nextStep: d.nextStep ?? null,
    occurredAt: toDate(d.occurredAt) ?? new Date(),
    dueAt: toDate(d.dueAt),
    completedAt: toDate(d.completedAt),
    isCompleted: Boolean(d.isCompleted),
    importBatchId: d.importBatchId ?? null,
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt),
  };
}

export async function listActivities(
  ownerId: string,
  maxRows = 150,
  signal?: AbortSignal,
): Promise<Activity[]> {
  const snap = await getDocs(
    query(col(ownerId, 'activities'), orderBy('occurredAt', 'desc'), limit(maxRows)),
    { signal },
  );
  return snap.docs.map((d) => mapActivity(d.id, d.data()));
}

export async function completeFollowUpAndScheduleNext(
  ownerId: string,
  actorLabel: string,
  activity: Activity,
  outcome: string,
  nextFollowUp?: { summary: string; dueAt: Date; type: Activity['type'] } | null,
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(col(ownerId, 'activities'), activity.id), {
    isCompleted: true,
    completedAt: serverTimestamp(),
    outcome: outcome || activity.outcome,
    nextStep: nextFollowUp?.summary ?? activity.nextStep,
    updatedAt: serverTimestamp(),
  });

  if (nextFollowUp) {
    const nextId = makeId();
    batch.set(doc(col(ownerId, 'activities'), nextId), {
      ownerId,
      companyId: activity.companyId,
      companyName: activity.companyName,
      contactId: activity.contactId,
      opportunityId: activity.opportunityId,
      type: nextFollowUp.type,
      summary: nextFollowUp.summary.slice(0, 1000),
      outcome: null,
      nextStep: null,
      occurredAt: serverTimestamp(),
      dueAt: Timestamp.fromDate(nextFollowUp.dueAt),
      completedAt: null,
      isCompleted: false,
      importBatchId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(doc(col(ownerId, 'companies'), activity.companyId), {
    lastContactAt: serverTimestamp(),
    nextAction: nextFollowUp ? nextFollowUp.summary.slice(0, 300) : null,
    nextActionDueAt: nextFollowUp ? Timestamp.fromDate(nextFollowUp.dueAt) : null,
    updatedAt: serverTimestamp(),
  });

  enqueueAuditLog(batch, ownerId, {
    actorLabel,
    action: 'complete_followup',
    entity: 'activity',
    entityId: activity.companyId,
    previousValues: { isCompleted: false },
    newValues: { isCompleted: true, outcome },
    changedFields: ['isCompleted', 'outcome'],
  });

  await batch.commit();
}
