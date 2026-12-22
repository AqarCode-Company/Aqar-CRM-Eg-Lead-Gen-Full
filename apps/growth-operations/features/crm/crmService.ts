import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DbHandle,
  type DocumentData,
} from '@aqar/api-client';
import { makeId, toDate } from './firestoreHelpers';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import { countrySchema, pipelineStageSchema, regionSchema, sectorSchema } from './validation';
import { enqueueAuditLog } from './auditService';
import { normalizeArabicText } from '@aqar/shared-utils';
import { ValidationAppError } from '@aqar/shared-utils';
import { makeId as makeIdFromHelpers } from './firestoreHelpers';
import type { AuditLog, Country, PipelineStage, ReferenceDataBundle, Region, Sector, Source, StageOutcomeType, Tag } from './types';

/** The CRM data layer for the ported routes (workspace-scoped by the server). */
const db: DbHandle = { kind: 'postgres-api' };

function col(ownerId: string, name: string) {
  return collection(db, 'workspaces', ownerId, name);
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
  input: { countryId: string; parentId?: string | null; level: Region['level']; nameAr: string; nameEn: string },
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

export async function createSector(
  ownerId: string,
  input: { code: string; nameAr: string; nameEn: string; sortOrder: number },
): Promise<void> {
  const parsed = sectorSchema.safeParse({ ...input, isActive: true });
  if (!parsed.success) throw new ValidationAppError('بيانات القطاع غير صالحة', 'Invalid sector');
  const id = `sec_${parsed.data.code}_${makeId().slice(0, 6)}`;
  try {
    await setDoc(doc(col(ownerId, 'sectors'), id), {
      ownerId,
      ...parsed.data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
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
