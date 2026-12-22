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
import { normalizeArabicText, ValidationAppError } from '@aqar/shared-utils';
import { makeId, toDate } from './firestoreHelpers';
import { enqueueAuditLog } from './auditService';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import { opportunitySchema } from './validation';
import type {
  Activity,
  Contact,
  Country,
  Opportunity,
  PipelineStage,
  ReferenceDataBundle,
  Region,
  Sector,
  Source,
  StageOutcomeType,
  Tag,
} from './types';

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

export async function fetchBoardData(ownerId: string, signal?: AbortSignal): Promise<BoardBundle> {
  try {
    const response = await callApi<{
      opportunities: Array<{ id: string; data: DocumentData }>;
      companies: Array<{ id: string; data: DocumentData }>;
      counts: BoardBundle['counts'];
    }>('board', {}, signal);
    return {
      opportunities: response.opportunities.map((doc) => mapOpportunity(doc.id, doc.data)),
      companies: response.companies.map((doc) => ({
        id: doc.id,
        governorateId: (doc.data.governorateId as string | null) ?? null,
        countryId: (doc.data.countryId as string | null) ?? null,
      })),
      counts: response.counts,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/board`);
  }
}

export async function listOpportunities(ownerId: string, maxRows = 150): Promise<Opportunity[]> {
  try {
    const snap = await getDocs(
      query(col(ownerId, 'opportunities'), orderBy('updatedAt', 'desc'), limit(maxRows)),
    );
    return snap.docs.map((d) => mapOpportunity(d.id, d.data())).filter((o) => !o.isDeleted);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/opportunities`);
  }
}

export async function createOpportunity(
  ownerId: string,
  actorLabel: string,
  input: {
    companyId: string;
    companyName: string;
    sectorId: string;
    title: string;
    stageCode: string;
    stageId?: string | null;
    estimatedValue?: number | null;
    currency?: string | null;
    probability?: number | null;
    lostReason?: string | null;
    deferredUntil?: Date | null;
    nextAction?: string | null;
    nextActionDueAt?: Date | null;
    notes?: string | null;
    status: Opportunity['status'];
  },
): Promise<string> {
  const parsed = opportunitySchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationAppError(
      'بيانات الفرصة غير مكتملة أو غير صالحة',
      parsed.error.issues[0]?.message ?? 'Invalid opportunity data',
    );
  }

  const oppId = makeId();
  try {
    const batch = writeBatch(db);
    batch.set(doc(col(ownerId, 'opportunities'), oppId), {
      ownerId,
      companyId: parsed.data.companyId,
      companyName: parsed.data.companyName,
      sectorId: parsed.data.sectorId,
      title: parsed.data.title,
      stageCode: parsed.data.stageCode,
      stageId: parsed.data.stageId ?? null,
      estimatedValue: parsed.data.estimatedValue ?? null,
      currency: parsed.data.currency ?? 'EGP',
      probability: parsed.data.probability ?? null,
      lostReason: parsed.data.lostReason ?? null,
      deferredUntil: parsed.data.deferredUntil
        ? Timestamp.fromDate(parsed.data.deferredUntil)
        : null,
      nextAction: parsed.data.nextAction ?? null,
      nextActionDueAt: parsed.data.nextActionDueAt
        ? Timestamp.fromDate(parsed.data.nextActionDueAt)
        : null,
      notes: parsed.data.notes ?? null,
      status: parsed.data.status,
      importBatchId: null,
      isDeleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(col(ownerId, 'companies'), parsed.data.companyId), {
      currentStageCode: parsed.data.stageCode,
      updatedAt: serverTimestamp(),
    });
    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'create',
      entity: 'opportunity',
      entityId: parsed.data.companyId,
      previousValues: null,
      newValues: { oppId, title: parsed.data.title, stageCode: parsed.data.stageCode },
      changedFields: ['title', 'stageCode'],
    });
    await batch.commit();
    return oppId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/opportunities/${oppId}`);
  }
}


export async function transitionOpportunityStage(
  ownerId: string,
  actorLabel: string,
  opp: Opportunity,
  targetStage: PipelineStage,
  options?: { lostReason?: string | null; deferredUntil?: Date | null },
): Promise<void> {
  const nextStatus: Opportunity['status'] = targetStage.outcomeType;

  if (nextStatus === 'lost' && !options?.lostReason?.trim()) {
    throw new ValidationAppError(
      'يجب إدخال سبب الخسارة عند نقل الفرصة إلى مرحلة خسارة',
      'Lost reason is required when moving to a Lost stage',
      'lostReason',
    );
  }
  if (nextStatus === 'deferred' && !options?.deferredUntil) {
    throw new ValidationAppError(
      'يجب تحديد تاريخ العودة للمتابعة عند تأجيل الفرصة',
      'Return date is required when moving to a Deferred stage',
      'deferredUntil',
    );
  }

  const probMap: Record<string, number> = {
    new: 10,
    contacted: 20,
    qualified: 40,
    proposal_demo: 60,
    negotiation: 80,
    won: 100,
    lost: 0,
    deferred: 25,
  };

  const actId = makeId();
  try {
    const batch = writeBatch(db);
    batch.update(doc(col(ownerId, 'opportunities'), opp.id), {
      stageCode: targetStage.code,
      stageId: targetStage.id,
      status: nextStatus,
      lostReason: nextStatus === 'lost' ? (options?.lostReason?.trim() ?? null) : null,
      deferredUntil:
        nextStatus === 'deferred' && options?.deferredUntil
          ? Timestamp.fromDate(options.deferredUntil)
          : null,
      probability: probMap[targetStage.code] ?? opp.probability ?? 30,
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(col(ownerId, 'companies'), opp.companyId), {
      currentStageCode: targetStage.code,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(col(ownerId, 'activities'), actId), {
      ownerId,
      companyId: opp.companyId,
      companyName: opp.companyName,
      contactId: null,
      opportunityId: opp.id,
      type: 'stage_change',
      summary: `${opp.stageCode} → ${targetStage.code}`,
      outcome: options?.lostReason ?? null,
      nextStep: null,
      occurredAt: serverTimestamp(),
      dueAt:
        nextStatus === 'deferred' && options?.deferredUntil
          ? Timestamp.fromDate(options.deferredUntil)
          : null,
      completedAt: serverTimestamp(),
      isCompleted: true,
      importBatchId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'stage_change',
      entity: 'opportunity',
      entityId: opp.companyId,
      previousValues: { stageCode: opp.stageCode, status: opp.status },
      newValues: { stageCode: targetStage.code, status: nextStatus },
      changedFields: ['stageCode', 'status'],
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${ownerId}/opportunities/${opp.id}`);
  }
}

// =============================================================================
// Activities & Follow-Ups
// =============================================================================

// =============================================================================
export interface BoardBundle {
  opportunities: Opportunity[];
  companies: Array<{ id: string; governorateId: string | null; countryId: string | null }>;
  counts: {
    companies: number;
    openOpportunities: number;
    activitiesDue: number;
    pipelineValue: number;
  };
}

/**
 * Everything the board needs in one request: the opportunities, the company
 * fields it groups by, and the headline counts computed as SQL aggregates on
 * the server instead of shipping rows the browser would only count.
 */

function mapOpportunity(id: string, d: DocumentData): Opportunity {
  return {
    id,
    ownerId: String(d.ownerId),
    companyId: String(d.companyId),
    companyName: String(d.companyName ?? ''),
    sectorId: String(d.sectorId ?? ''),
    title: String(d.title ?? ''),
    stageCode: String(d.stageCode ?? 'new'),
    stageId: d.stageId ?? null,
    estimatedValue: typeof d.estimatedValue === 'number' ? d.estimatedValue : null,
    currency: d.currency ?? null,
    probability: typeof d.probability === 'number' ? d.probability : null,
    lostReason: d.lostReason ?? null,
    deferredUntil: toDate(d.deferredUntil),
    nextAction: d.nextAction ?? null,
    nextActionDueAt: toDate(d.nextActionDueAt),
    notes: d.notes ?? null,
    status: (d.status as Opportunity['status']) || 'open',
    importBatchId: d.importBatchId ?? null,
    isDeleted: Boolean(d.isDeleted),
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt),
  };
}

export async function fetchReferenceData(ownerId: string): Promise<ReferenceDataBundle> {
  try {
    const [secSnap, ctrSnap, regSnap, stgSnap, srcSnap, tagSnap] = await Promise.all([
      getDocs(query(col(ownerId, 'sectors'), limit(100))),
      getDocs(query(col(ownerId, 'countries'), limit(100))),
      getDocs(query(col(ownerId, 'regions'), limit(500))),
      getDocs(query(col(ownerId, 'pipelineStages'), limit(300))),
      getDocs(query(col(ownerId, 'sources'), limit(100))),
      getDocs(query(col(ownerId, 'tags'), limit(200))),
    ]);

    const sectors: Sector[] = secSnap.docs
      .map((s) => {
        const d = s.data();
        return {
          id: s.id,
          ownerId: String(d.ownerId),
          code: String(d.code),
          nameAr: String(d.nameAr),
          nameEn: String(d.nameEn),
          sortOrder: Number(d.sortOrder ?? 0),
          isActive: Boolean(d.isActive),
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
        };
      })
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const countries: Country[] = ctrSnap.docs.map((c) => {
      const d = c.data();
      return {
        id: c.id,
        ownerId: String(d.ownerId),
        code: String(d.code),
        nameAr: String(d.nameAr),
        nameEn: String(d.nameEn),
        currency: String(d.currency),
        callingCode: String(d.callingCode),
        timezone: String(d.timezone),
        isActive: Boolean(d.isActive),
        createdAt: toDate(d.createdAt),
        updatedAt: toDate(d.updatedAt),
      };
    });

    const regions: Region[] = regSnap.docs.map((r) => {
      const d = r.data();
      return {
        id: r.id,
        ownerId: String(d.ownerId),
        countryId: String(d.countryId),
        parentId: d.parentId ?? null,
        level: d.level,
        nameAr: String(d.nameAr),
        nameEn: String(d.nameEn),
        normalizedName: String(d.normalizedName ?? ''),
        isActive: Boolean(d.isActive),
        createdAt: toDate(d.createdAt),
        updatedAt: toDate(d.updatedAt),
      };
    });

    const pipelineStages: PipelineStage[] = stgSnap.docs
      .map((st) => {
        const d = st.data();
        return {
          id: st.id,
          ownerId: String(d.ownerId),
          sectorId: String(d.sectorId),
          code: String(d.code),
          nameAr: String(d.nameAr),
          nameEn: String(d.nameEn),
          position: Number(d.position ?? 0),
          outcomeType: d.outcomeType as StageOutcomeType,
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
        };
      })
      .sort((a, b) => a.position - b.position);

    const sources: Source[] = srcSnap.docs.map((s) => {
      const d = s.data();
      return {
        id: s.id,
        ownerId: String(d.ownerId),
        code: String(d.code),
        nameAr: String(d.nameAr),
        nameEn: String(d.nameEn),
        isActive: Boolean(d.isActive),
        createdAt: toDate(d.createdAt),
        updatedAt: toDate(d.updatedAt),
      };
    });

    const tags: Tag[] = tagSnap.docs.map((t) => {
      const d = t.data();
      return {
        id: t.id,
        ownerId: String(d.ownerId),
        nameAr: String(d.nameAr),
        nameEn: String(d.nameEn),
        normalizedName: String(d.normalizedName ?? ''),
        createdAt: toDate(d.createdAt),
        updatedAt: toDate(d.updatedAt),
      };
    });

    return { sectors, countries, regions, pipelineStages, sources, tags };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/referenceData`);
  }
}
