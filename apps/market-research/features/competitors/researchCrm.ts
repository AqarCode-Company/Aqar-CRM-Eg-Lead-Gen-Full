import {
  collection, doc, getDocs, limit, query, serverTimestamp, writeBatch, callApi, type DbHandle,
} from '@aqar/api-client';
import { makeId } from './firestoreHelpers';
import { enqueueAuditLog } from './auditService';
import { enqueueCompetitorAudit } from './competitorAudit';

const db: DbHandle = { kind: 'postgres-api' };

export interface ResearchCompany {
  id: string;
  nameAr: string | null;
  nameEn: string | null;
  sectorId: string;
  currentStageCode: string | null;
}

export interface ResearchSector {
  id: string;
  nameAr: string;
  nameEn: string;
}

export interface ResearchStage extends ResearchSector {
  code: string;
  sectorId: string;
  outcomeType: string;
  position: number;
}

export interface ResearchReferences {
  sectors: ResearchSector[];
  pipelineStages: ResearchStage[];
}

export async function getResearchReferences(ownerId: string): Promise<ResearchReferences> {
  const [sectors, stages] = await Promise.all([
    getDocs(query(collection(db, 'workspaces', ownerId, 'sectors'), limit(100))),
    getDocs(query(collection(db, 'workspaces', ownerId, 'pipelineStages'), limit(300))),
  ]);
  return {
    sectors: sectors.docs.filter((row) => (row.data().level ?? 'type') === 'type').map((row) => ({
      id: row.id, nameAr: String(row.data().nameAr ?? ''), nameEn: String(row.data().nameEn ?? ''),
    })),
    pipelineStages: stages.docs.map((row) => ({
      id: row.id, nameAr: String(row.data().nameAr ?? ''), nameEn: String(row.data().nameEn ?? ''),
      code: String(row.data().code ?? ''), sectorId: String(row.data().sectorId ?? ''),
      outcomeType: String(row.data().outcomeType ?? ''), position: Number(row.data().position ?? 0),
    })).sort((a, b) => a.position - b.position),
  };
}

/** What the workspace calls a pipeline stage. A code with no stage behind it is shown as it is stored. */
export function stageName(refs: ResearchReferences | null, code: string, locale: 'ar' | 'en'): string {
  const stage = refs?.pipelineStages.find((entry) => entry.code === code);
  return (locale === 'ar' ? stage?.nameAr : stage?.nameEn) || code;
}

export async function searchResearchCompanies(search: string): Promise<ResearchCompany[]> {
  const result = await callApi<{ items: Array<{ id: string; data: Record<string, unknown> }> }>(
    'companies-page', {
      filters: { search }, search, page: 0, pageSize: 8, sortBy: 'name', sortDir: 'asc', locale: 'ar',
    },
  );
  return result.items.map(({ id, data }) => ({
    id, nameAr: typeof data.nameAr === 'string' ? data.nameAr : null,
    nameEn: typeof data.nameEn === 'string' ? data.nameEn : null,
    sectorId: String(data.sectorId ?? ''),
    currentStageCode: typeof data.currentStageCode === 'string' ? data.currentStageCode : null,
  }));
}

/** Uses the same opportunity, company update and audit writes as the CRM flow. */
export async function createResearchOpportunity(ownerId: string, actorLabel: string, findingId: string, input: {
  companyId: string; companyName: string; sectorId: string; title: string;
  stageCode: string; stageId: string | null; estimatedValue: number | null; notes: string | null;
}): Promise<string> {
  if (!input.companyId || !input.companyName.trim() || !input.sectorId || !input.title.trim() ||
      !input.stageCode || input.title.length > 200 || input.companyName.length > 200 ||
      (input.notes?.length ?? 0) > 2000 ||
      (input.estimatedValue !== null && (!Number.isFinite(input.estimatedValue) ||
        input.estimatedValue < 0 || input.estimatedValue > 1000000000))) {
    throw new Error('Invalid opportunity data');
  }
  const id = makeId();
  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'workspaces', ownerId, 'opportunities'), id), {
    ...input, ownerId, title: input.title.trim(), companyName: input.companyName.trim(),
    currency: 'EGP', probability: null, status: 'open', importBatchId: null, isDeleted: false,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  batch.update(doc(collection(db, 'workspaces', ownerId, 'companies'), input.companyId), {
    currentStageCode: input.stageCode, updatedAt: serverTimestamp(),
  });
  enqueueAuditLog(batch, ownerId, {
    actorLabel, action: 'create', entity: 'opportunity', entityId: input.companyId,
    newValues: { oppId: id, title: input.title, stageCode: input.stageCode },
    changedFields: ['title', 'stageCode'],
  });
  batch.update(doc(collection(db, 'workspaces', ownerId, 'competitorFindings'), findingId), {
    status: 'converted', convertedOpportunityId: id,
    reviewedAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  enqueueCompetitorAudit(batch, ownerId, {
    action: 'competitor.finding.converted', entityId: findingId, entity: 'finding', actorLabel,
    newValues: { status: 'converted', convertedOpportunityId: id },
  });
  await batch.commit();
  return id;
}
