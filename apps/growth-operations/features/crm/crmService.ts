import {
  callApi,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DbHandle,
  type DocumentData,
  type WireOp,
} from '@aqar/api-client';
import {
  buildSearchText,
  buildSearchTokens,
  normalizeArabicText,
  ValidationAppError,
} from '@aqar/shared-utils';
import { makeId, toDate } from './firestoreHelpers';
import { enqueueAuditLog } from './auditService';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import { DEFAULT_PIPELINE_STAGES } from './seedService';
import { companySchema, countrySchema, pipelineStageSchema, regionSchema, sectorSchema } from './validation';
import { normalizePhoneNumber } from '@aqar/shared-utils';
import { inferLocationHierarchy, qualifierForCountry } from './location';
import { buildCompanyUpdateDiff } from './companyUpdateDiff';
import type {
  MarketEntry,
  MarketLevel,
  RegionDirection,
  Activity,
  Attachment,
  AuditLog,
  Company,
  Contact,
  Country,
  Opportunity,
  PipelineStage,
  ReferenceDataBundle,
  Region,
  Source,
  StageOutcomeType,
  Tag,
  WebsiteStatus,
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

// =============================================================================
// Activities & Follow-Ups
// =============================================================================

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

/**
 * A reference set, in the shape the callers already read: `{ id, data() }`.
 *
 * The batched action returns plain wire documents; the screens were written against Firestore's
 * snapshot shape, and this keeps every one of those call sites unchanged.
 */
interface ReferenceWireDoc {
  id: string;
  data: Record<string, unknown>;
}

function referenceSnapshot(docs: ReferenceWireDoc[] | undefined) {
  return { docs: (docs ?? []).map((doc) => ({ id: doc.id, data: () => doc.data as DocumentData })) };
}

export async function fetchReferenceData(ownerId: string): Promise<ReferenceDataBundle> {
  try {
    // One request for all six sets. Six parallel `query` calls was the fan-out that made a cold
    // dashboard pay the whole function path six times over, queue on the same pool, and let the
    // slowest of them outlive its socket. The server answers this action from a single statement.
    const reference = await callApi<Record<string, ReferenceWireDoc[]>>('reference-data', {});
    const [secSnap, ctrSnap, regSnap, stgSnap, srcSnap, tagSnap] = [
      referenceSnapshot(reference.sectors),
      referenceSnapshot(reference.countries),
      referenceSnapshot(reference.regions),
      referenceSnapshot(reference.pipelineStages),
      referenceSnapshot(reference.sources),
      referenceSnapshot(reference.tags),
    ];

    const markets: MarketEntry[] = secSnap.docs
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
          level: d.level ?? 'type',
          parentId: d.parentId ?? null,
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
        };
      })
      .sort((a, b) => a.sortOrder - b.sortOrder);
    // Businesses and niches share the table; a company is only ever filed under a type.
    const sectors = markets.filter((entry) => entry.level === 'type');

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
        direction: d.direction ?? null,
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

    return { sectors, markets, countries, regions, pipelineStages, sources, tags };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/referenceData`);
  }
}

// =============================================================================
// Companies CRUD, Search & Pagination
// =============================================================================

// =============================================================================
// Company Workspace Detail Bundle
// =============================================================================

// =============================================================================
// Settings Reference Entities & Workspace Preferences
// =============================================================================

function mapCompany(id: string, d: DocumentData): Company {
  return {
    id,
    ownerId: String(d.ownerId),
    nameAr: d.nameAr ?? null,
    nameEn: d.nameEn ?? null,
    normalizedName: String(d.normalizedName ?? ''),
    sectorId: String(d.sectorId ?? ''),
    countryId: String(d.countryId ?? ''),
    governorateId: d.governorateId ?? null,
    cityId: d.cityId ?? null,
    areaId: d.areaId ?? null,
    regionLabel: d.regionLabel ?? null,
    propertyType: d.propertyType ?? null,
    roomCount: typeof d.roomCount === 'number' ? d.roomCount : null,
    address: d.address ?? null,
    phone: d.phone ?? null,
    phoneE164: d.phoneE164 ?? null,
    email: d.email ?? null,
    website: d.website ?? null,
    demoUrl: d.demoUrl ?? null,
    websiteStatus: (d.websiteStatus as WebsiteStatus) || 'unknown',
    sourceId: d.sourceId ?? null,
    tagIds: Array.isArray(d.tagIds) ? d.tagIds.map(String) : [],
    currentStageCode: d.currentStageCode ?? null,
    lastContactAt: toDate(d.lastContactAt),
    nextAction: d.nextAction ?? null,
    nextActionDueAt: toDate(d.nextActionDueAt),
    notes: d.notes ?? null,
    isDemo: d.isDemo === true,
    searchTokens: Array.isArray(d.searchTokens) ? d.searchTokens.map(String) : [],
    searchText: String(d.searchText ?? ''),
    importBatchId: d.importBatchId ?? null,
    isDeleted: Boolean(d.isDeleted),
    deletedAt: toDate(d.deletedAt),
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt),
  };
}

export interface CreateCompanyInput {
  nameAr?: string | null;
  nameEn?: string | null;
  sectorId: string;
  countryId: string;
  governorateId?: string | null;
  cityId?: string | null;
  areaId?: string | null;
  regionLabel?: string | null;
  propertyType?: string | null;
  roomCount?: number | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  demoUrl?: string | null;
  websiteStatus: WebsiteStatus;
  sourceId?: string | null;
  tagIds?: string[];
  currentStageCode?: string | null;
  nextAction?: string | null;
  nextActionDueAt?: Date | null;
  notes?: string | null;
  allowDuplicate?: boolean;
}

export function buildCompanyUpdatePlan(params: {
  ownerId: string;
  actorLabel: string;
  companyId: string;
  input: CreateCompanyInput;
  prev: Company;
  refs: ReferenceDataBundle;
  auditAction?: string;
  actorType?: 'user' | 'assistant';
}): CompanyWritePlan | null {
  const { ownerId, actorLabel, companyId, input, prev, refs } = params;
  const parsed = companySchema.safeParse({
    ...input,
    nameAr: input.nameAr || null,
    nameEn: input.nameEn || null,
    email: input.email || null,
    tagIds: input.tagIds ?? [],
  });
  if (!parsed.success) {
    throw new ValidationAppError(
      'البيانات المدخلة غير صالحة',
      parsed.error.issues[0]?.message ?? 'Invalid company data',
    );
  }

  const country = refs.countries.find((c) => c.id === parsed.data.countryId);
  const phoneRes = normalizePhoneNumber(parsed.data.phone, country?.callingCode ?? '+20');
  const primaryName = parsed.data.nameAr || parsed.data.nameEn || '';
  const resolvedLoc = inferLocationHierarchy(
    {
      countryId: parsed.data.countryId,
      governorateId: parsed.data.governorateId ?? null,
      cityId: parsed.data.cityId ?? null,
      areaId: parsed.data.areaId ?? null,
      regionLabel: parsed.data.regionLabel ?? null,
      address: parsed.data.address ?? null,
    },
    refs.regions,
    qualifierForCountry(parsed.data.countryId),
  );
  const unresolvedLocationRef = (id: string | null | undefined) =>
    Boolean(id && !refs.regions.some((region) => region.id === id));
  const preserveUnresolvedLocation = (
    requestedId: string | null | undefined,
    resolvedId: string | null,
    previousId: string | null,
  ) => input.countryId === prev.countryId && unresolvedLocationRef(requestedId)
    ? previousId
    : resolvedId;
  const resolvedGovernorateId = preserveUnresolvedLocation(parsed.data.governorateId, resolvedLoc.governorateId, prev.governorateId);
  const resolvedCityId = preserveUnresolvedLocation(parsed.data.cityId, resolvedLoc.cityId, prev.cityId);
  const resolvedAreaId = preserveUnresolvedLocation(parsed.data.areaId, resolvedLoc.areaId, prev.areaId);
  const gov = refs.regions.find((r) => r.id === resolvedGovernorateId);
  const city = refs.regions.find((r) => r.id === resolvedCityId);
  const area = refs.regions.find((r) => r.id === resolvedAreaId);
  const hasUnresolvedStoredLocation = input.countryId === prev.countryId && [
    parsed.data.governorateId,
    parsed.data.cityId,
    parsed.data.areaId,
  ].some(unresolvedLocationRef);
  const regionLabel =
    parsed.data.regionLabel ||
    [gov?.nameAr, city?.nameAr, area?.nameAr].filter(Boolean).join(' · ') ||
    (hasUnresolvedStoredLocation ? prev.regionLabel : null);

  const tagNames = (parsed.data.tagIds ?? [])
    .map((tid) => refs.tags.find((t) => t.id === tid))
    .filter(Boolean)
    .flatMap((t) => [t!.nameAr, t!.nameEn]);

  const searchParts = [
    parsed.data.nameAr,
    parsed.data.nameEn,
    parsed.data.propertyType,
    parsed.data.address,
    regionLabel,
    gov?.nameAr,
    gov?.nameEn,
    city?.nameAr,
    city?.nameEn,
    phoneRes.raw,
    phoneRes.e164,
    parsed.data.email,
    parsed.data.website,
    parsed.data.demoUrl,
    ...tagNames,
  ];

  const updateFields = {
    nameAr: parsed.data.nameAr ?? null,
    nameEn: parsed.data.nameEn ?? null,
    normalizedName: normalizeArabicText(primaryName),
    sectorId: parsed.data.sectorId,
    countryId: parsed.data.countryId,
    governorateId: resolvedGovernorateId,
    cityId: resolvedCityId,
    areaId: resolvedAreaId,
    regionLabel,
    propertyType: parsed.data.propertyType ?? null,
    roomCount: parsed.data.roomCount ?? null,
    address: parsed.data.address ?? null,
    phone: phoneRes.raw,
    phoneE164: phoneRes.e164,
    email: parsed.data.email || null,
    website: parsed.data.website ?? null,
    demoUrl: parsed.data.demoUrl || null,
    websiteStatus: parsed.data.websiteStatus,
    sourceId: parsed.data.sourceId ?? null,
    tagIds: parsed.data.tagIds ?? [],
    currentStageCode: parsed.data.currentStageCode ?? prev.currentStageCode ?? 'new',
    nextAction: parsed.data.nextAction ?? null,
    nextActionDueAt: parsed.data.nextActionDueAt
      ? Timestamp.fromDate(parsed.data.nextActionDueAt)
      : null,
    notes: parsed.data.notes ?? null,
    searchTokens: buildSearchTokens(searchParts),
    searchText: buildSearchText(searchParts),
    updatedAt: serverTimestamp(),
  };

  // Only the fields that actually changed are written. A blank field that came from a
  // record the form could not resolve is therefore never written back as null, and an
  // empty value reaches the database only when the user cleared a field that had one.
  const { changed, derivedKeys } = buildCompanyUpdateDiff(
    updateFields,
    prev as unknown as Record<string, unknown>,
    {
      searchTokens: [
        'nameAr',
        'nameEn',
        'propertyType',
        'address',
        'regionLabel',
        'phone',
        'phoneE164',
        'email',
        'website',
        'demoUrl',
        'tagIds',
        'governorateId',
        'cityId',
      ],
      searchText: [
        'nameAr',
        'nameEn',
        'propertyType',
        'address',
        'regionLabel',
        'phone',
        'phoneE164',
        'email',
        'website',
        'demoUrl',
        'tagIds',
        'governorateId',
        'cityId',
      ],
      updatedAt: [],
    },
  );

  const changedKeys = Object.keys(changed);
  if (changedKeys.length === 0) {
    // Nothing changed, so nothing is written and the record keeps its updatedAt.
    return null;
  }

  const writeFields: Record<string, unknown> = { ...changed };
  for (const key of derivedKeys) {
    writeFields[key] = (updateFields as unknown as Record<string, unknown>)[key];
  }

  const batch = writeBatch(db);
  batch.update(doc(col(ownerId, 'companies'), companyId), writeFields);
  enqueueAuditLog(batch, ownerId, {
    actorLabel,
    actorType: params.actorType,
    action: params.auditAction ?? 'update',
    entity: 'company',
    entityId: companyId,
    previousValues: {
      nameAr: prev.nameAr,
      nameEn: prev.nameEn,
      phoneE164: prev.phoneE164,
      demoUrl: prev.demoUrl ?? null,
      websiteStatus: prev.websiteStatus,
      currentStageCode: prev.currentStageCode,
    },
    newValues: {
      nameAr: updateFields.nameAr,
      nameEn: updateFields.nameEn,
      phoneE164: updateFields.phoneE164,
      demoUrl: updateFields.demoUrl,
      websiteStatus: updateFields.websiteStatus,
      currentStageCode: updateFields.currentStageCode,
    },
    changedFields: changedKeys,
  });

  return { ops: batch.takeOps(), changedFields: changedKeys };
}

export interface CompanyWritePlan {
  ops: WireOp[];
  changedFields: string[];
}

/**
 * The company edit path, as a plan rather than a commit: the same validation, the same derived
 * fields (normalised name, phone, region label, search tokens and text) and the same audit row a
 * human edit writes. updateCompany commits it directly. Applying an approved proposal sends these
 * same operations to the server, which checks them against the proposal's own payload before
 * running them in one transaction with the proposal state and the field sources.
 * Returns null when nothing changed, which is what the edit form does: no write, no audit row.
 */

// =============================================================================
// Saved Views
// =============================================================================

export async function fetchCompanyDetailBundle(
  ownerId: string,
  companyId: string,
  signal?: AbortSignal,
): Promise<CompanyDetailBundle | null> {
  try {
    const companySnap = await getDoc(doc(col(ownerId, 'companies'), companyId), { signal });
    if (!companySnap.exists()) return null;
    const company = mapCompany(companySnap.id, companySnap.data());

    const [contactsSnap, oppsSnap, actsSnap, attSnap, auditsSnap] = await Promise.all([
      getDocs(query(col(ownerId, 'contacts'), where('companyId', '==', companyId), limit(100)), { signal }),
      getDocs(query(col(ownerId, 'opportunities'), where('companyId', '==', companyId), limit(100)), { signal }),
      getDocs(query(col(ownerId, 'activities'), where('companyId', '==', companyId), limit(150)), { signal }),
      getDocs(query(col(ownerId, 'attachments'), where('companyId', '==', companyId), limit(100)), { signal }),
      getDocs(query(col(ownerId, 'auditLogs'), where('entityId', '==', companyId), limit(100)), { signal }),
    ]);

    const contacts = contactsSnap.docs
      .map((d) => mapContact(d.id, d.data()))
      .filter((c) => !c.isDeleted);

    const opportunities = oppsSnap.docs
      .map((d) => mapOpportunity(d.id, d.data()))
      .filter((o) => !o.isDeleted)
      .sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));

    const activities = actsSnap.docs
      .map((d) => mapActivity(d.id, d.data()))
      .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());

    const attachments: Attachment[] = attSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        companyId: String(data.companyId),
        opportunityId: data.opportunityId ?? null,
        fileName: String(data.fileName),
        mimeType: String(data.mimeType),
        sizeBytes: Number(data.sizeBytes ?? 0),
        externalUrl: data.externalUrl ?? null,
        notes: data.notes ?? null,
        createdAt: toDate(data.createdAt),
      };
    });

    const auditLogs: AuditLog[] = auditsSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId),
          actorType: data.actorType,
          actorLabel: String(data.actorLabel),
          action: String(data.action),
          entity: String(data.entity),
          entityId: String(data.entityId),
          previousValues: data.previousValues ?? null,
          newValues: data.newValues ?? null,
          changedFields: Array.isArray(data.changedFields) ? data.changedFields.map(String) : [],
          userAgent: data.userAgent ?? null,
          createdAt: toDate(data.createdAt),
        };
      })
      .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));

    return { company, contacts, opportunities, activities, attachments, auditLogs };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `workspaces/${ownerId}/companies/${companyId}`);
  }
}

// =============================================================================
// Contacts CRUD
// =============================================================================
/**
 * How many contacts this workspace actually holds. The list loads a page, so its length is
 * the page size, not the size of the list; the header needs the count from the store.
 */

// =============================================================================
// Opportunities CRUD & Stage Transitions
// =============================================================================

/**
 * Mark a company as a demo project, or stop marking it.
 *
 * A demo is a company the owner made to show a client what a site would look like; it must never count as
 * a real prospect, which is why the flag lives on the row and the prospects list reads it. It is its own
 * write rather than a field on the company form, so a click is one small audit entry and nothing else.
 */
export interface CompanyDetailBundle {
  company: Company;
  contacts: Contact[];
  opportunities: Opportunity[];
  activities: Activity[];
  attachments: Attachment[];
  auditLogs: AuditLog[];
}

export async function createCountry(
  ownerId: string,
  input: { code: string; nameAr: string; nameEn: string; currency: string; callingCode: string; timezone: string },
): Promise<void> {
  const parsed = countrySchema.safeParse({ ...input, code: input.code.toUpperCase(), isActive: true });
  if (!parsed.success) throw new ValidationAppError('بيانات الدولة غير صالحة', 'Invalid country');
  const id = `ctr_${parsed.data.code.toLowerCase()}_${makeId().slice(0, 6)}`;
  try {
    await setDoc(doc(col(ownerId, 'countries'), id), {
      ownerId,
      ...parsed.data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/countries/${id}`);
  }
}

export async function createPipelineStage(
  ownerId: string,
  input: { sectorId: string; code: string; nameAr: string; nameEn: string; position: number; outcomeType: StageOutcomeType },
): Promise<void> {
  const parsed = pipelineStageSchema.safeParse(input);
  if (!parsed.success) throw new ValidationAppError('بيانات المرحلة غير صالحة', 'Invalid stage');
  const id = `stg_${makeId().slice(0, 12)}`;
  try {
    await setDoc(doc(col(ownerId, 'pipelineStages'), id), {
      ownerId,
      ...parsed.data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/pipelineStages/${id}`);
  }
}

export async function createRegion(
  ownerId: string,
  input: { countryId: string; parentId?: string | null; level: Region['level']; direction?: RegionDirection | null; nameAr: string; nameEn: string },
): Promise<void> {
  const parsed = regionSchema.safeParse({ ...input, isActive: true });
  if (!parsed.success) throw new ValidationAppError('بيانات المنطقة غير صالحة', 'Invalid region');
  const id = `reg_${makeId().slice(0, 12)}`;
  try {
    await setDoc(doc(col(ownerId, 'regions'), id), {
      ownerId,
      countryId: parsed.data.countryId,
      parentId: parsed.data.parentId ?? null,
      level: parsed.data.level,
      direction: parsed.data.direction ?? null,
      nameAr: parsed.data.nameAr,
      nameEn: parsed.data.nameEn,
      normalizedName: normalizeArabicText(`${parsed.data.nameAr} ${parsed.data.nameEn}`),
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/regions/${id}`);
  }
}

/** Moves a governorate to another direction of its country, or takes it out of the split. */
export async function setRegionDirection(ownerId: string, id: string, direction: RegionDirection | null): Promise<void> {
  try {
    await updateDoc(doc(col(ownerId, 'regions'), id), { direction, updatedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${ownerId}/regions/${id}`);
  }
}

/** Moves a type under another niche, or a niche under another business. */
export async function setMarketParent(ownerId: string, id: string, parentId: string | null): Promise<void> {
  try {
    await updateDoc(doc(col(ownerId, 'sectors'), id), { parentId, updatedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${ownerId}/sectors/${id}`);
  }
}

/** A new type also gets the default pipeline stages, because an opportunity cannot be opened without one. */
export async function createSector(
  ownerId: string,
  input: { code: string; nameAr: string; nameEn: string; sortOrder: number; level: MarketLevel; parentId: string | null },
): Promise<void> {
  const parsed = sectorSchema.safeParse({ ...input, isActive: true });
  if (!parsed.success) throw new ValidationAppError('بيانات القطاع غير صالحة', 'Invalid sector');
  const id = `sec_${parsed.data.code}_${makeId().slice(0, 6)}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(col(ownerId, 'sectors'), id), {
      ownerId,
      ...parsed.data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (parsed.data.level === 'type') {
      for (const stage of DEFAULT_PIPELINE_STAGES) {
        batch.set(doc(col(ownerId, 'pipelineStages'), `stg_${makeId().slice(0, 12)}`), {
          ownerId,
          sectorId: id,
          ...stage,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/sectors/${id}`);
  }
}

export async function createSource(
  ownerId: string,
  input: { code: string; nameAr: string; nameEn: string },
): Promise<void> {
  const id = `src_${makeId().slice(0, 10)}`;
  try {
    await setDoc(doc(col(ownerId, 'sources'), id), {
      ownerId,
      code: input.code.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 40),
      nameAr: input.nameAr.trim().slice(0, 100),
      nameEn: input.nameEn.trim().slice(0, 100),
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/sources/${id}`);
  }
}

export async function createTag(
  ownerId: string,
  input: { nameAr: string; nameEn: string },
): Promise<void> {
  const id = `tag_${makeId().slice(0, 10)}`;
  try {
    await setDoc(doc(col(ownerId, 'tags'), id), {
      ownerId,
      nameAr: input.nameAr.trim().slice(0, 80),
      nameEn: input.nameEn.trim().slice(0, 80),
      normalizedName: normalizeArabicText(`${input.nameAr} ${input.nameEn}`),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workspaces/${ownerId}/tags/${id}`);
  }
}

// =============================================================================
// Audit Logs Query
// =============================================================================

export async function updateWorkspacePreferences(
  ownerId: string,
  actorLabel: string,
  prefs: { locale: 'ar' | 'en'; timezone: string; pageSize: number; ownerName: string },
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', ownerId), {
      locale: prefs.locale,
      timezone: prefs.timezone.slice(0, 64),
      pageSize: Math.min(100, Math.max(10, prefs.pageSize)),
      ownerName: prefs.ownerName.slice(0, 120),
      updatedAt: serverTimestamp(),
    });
    enqueueAuditLog(batch, ownerId, {
      actorLabel,
      action: 'update',
      entity: 'workspace',
      entityId: ownerId,
      previousValues: null,
      newValues: prefs,
      changedFields: ['locale', 'timezone', 'pageSize', 'ownerName'],
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workspaces/${ownerId}`);
  }
}

export async function listAuditLogs(ownerId: string, maxRows = 100, signal?: AbortSignal): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(
      query(col(ownerId, 'auditLogs'), orderBy('createdAt', 'desc'), limit(maxRows)),
      { signal },
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        actorType: data.actorType,
        actorLabel: String(data.actorLabel),
        action: String(data.action),
        entity: String(data.entity),
        entityId: String(data.entityId),
        previousValues: data.previousValues ?? null,
        newValues: data.newValues ?? null,
        changedFields: Array.isArray(data.changedFields) ? data.changedFields.map(String) : [],
        userAgent: data.userAgent ?? null,
        createdAt: toDate(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/auditLogs`);
  }
}
