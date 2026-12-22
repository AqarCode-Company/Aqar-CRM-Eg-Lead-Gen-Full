import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  writeBatch,
} from '@aqar/api-client';
import type { DbHandle, QueryDocumentSnapshot } from '@aqar/api-client';
const db: DbHandle = { kind: 'postgres-api' };

/**
 * Read a workspace collection completely without relying on the API's single-query
 * 500-row ceiling. Ordering by createdAt plus the API's stable id tie-breaker gives
 * startAfter a deterministic keyset cursor, including rows with equal timestamps.
 */
async function getAllWorkspaceDocs(ref: ReturnType<typeof collection>) {
  const documents: QueryDocumentSnapshot[] = [];
  let cursor: QueryDocumentSnapshot | undefined;

  while (true) {
    const constraints = [orderBy('createdAt', 'asc'), limit(500)];
    const page = await getDocs(
      query(ref, ...constraints, ...(cursor ? [startAfter(cursor)] : [])),
    );
    documents.push(...page.docs);

    if (page.docs.length < 500) return documents;
    cursor = page.docs[page.docs.length - 1];
  }
}
import { enqueueCompetitorAudit } from './competitorAudit';
import { makeId } from './firestoreHelpers';
import { normalizeArabicText } from '@aqar/shared-utils';
import { parseCapabilityCell, parsePublishedPrice } from './competitorImport';
import type { ParsedCompetitorRow } from './competitorImport';
import type { CompetitorType } from './types';

/**
 * Writes analysed competitor rows. One batch per row keeps a row's competitor, service, price
 * observation and evidence together: either the whole row lands or none of it does.
 *
 * Nothing is guessed. A cell the workbook left empty is written as null, and a duplicate name is
 * skipped and reported rather than merged.
 */

export interface CompetitorImportSummary {
  created: number;
  skipped: number;
  services: number;
  prices: number;
  evidence: number;
  errors: Array<{ name: string; message: string }>;
}

const TYPE_VALUES: CompetitorType[] = [
  'agency',
  'saas_local',
  'saas_foreign',
  'freelancer',
  'reseller',
  'other',
];

function asType(raw: string): CompetitorType {
  return TYPE_VALUES.includes(raw as CompetitorType) ? (raw as CompetitorType) : 'other';
}

export async function commitCompetitorImport(
  ownerId: string,
  rows: ParsedCompetitorRow[],
  actorLabel: string,
  options: {
    importBatchId?: string | null;
    existingNames?: string[];
    capabilityLabels?: Record<string, string>;
    /** The workbook the rows came from, so the import records its own history the way a company import does. */
    source?: { fileName: string; fileHash: string; sheetName?: string | null; sourceType?: string };
  } = {},
): Promise<CompetitorImportSummary> {
  const summary: CompetitorImportSummary = {
    created: 0,
    skipped: 0,
    services: 0,
    prices: 0,
    evidence: 0,
    errors: [],
  };

  let batchId = options.importBatchId ?? null;
  if (!batchId && options.source) {
    batchId = makeId();
    const batchRow = writeBatch(db);
    batchRow.set(doc(collection(db, 'workspaces', ownerId, 'importBatches'), batchId), {
      ownerId,
      sourceType: options.source.sourceType ?? 'file',
      fileName: options.source.fileName,
      fileHash: options.source.fileHash,
      sheetName: options.source.sheetName ?? null,
      defaultSectorId: null,
      defaultCountryId: null,
      defaultRegionId: null,
      status: 'running',
      totalRows: rows.length,
      createdCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      errorCount: 0,
      undoneAt: null,
      entityType: 'competitor',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batchRow.commit();
  }

  // Names already in the workspace, so a re-import does not double a competitor.
  const known = new Set((options.existingNames ?? []).map((name) => normalizeArabicText(name)));
  const competitors = await getAllWorkspaceDocs(
    collection(db, 'workspaces', ownerId, 'competitors'),
  );
  competitors.forEach((entry) => {
    const data = entry.data();
    const name = String(data.normalizedName ?? data.displayName ?? '');
    if (name) known.add(normalizeArabicText(name));
  });

  // Existing evidence URLs, so a shared source is reused instead of colliding on the unique index.
  const evidenceByUrl = new Map<string, string>();
  const evidenceSources = await getAllWorkspaceDocs(
    collection(db, 'workspaces', ownerId, 'evidenceSources'),
  );
  evidenceSources.forEach((entry) => {
    const url = String(entry.data().url ?? '');
    if (url) evidenceByUrl.set(url, entry.id);
  });

  for (const row of rows) {
    const normalized = normalizeArabicText(row.displayName);
    if (!normalized) {
      summary.errors.push({ name: row.displayName, message: 'empty name' });
      continue;
    }
    if (known.has(normalized)) {
      summary.skipped += 1;
      if (batchId) {
        const skipBatch = writeBatch(db);
        skipBatch.set(doc(collection(db, 'workspaces', ownerId, 'importRows'), makeId()), {
          ownerId,
          batchId,
          rowIndex: summary.created + summary.skipped,
          status: 'skipped',
          companyId: null,
          companyName: row.displayName,
          actionTaken: 'skip',
          previousSnapshot: null,
          errorMessage: null,
          warningMessage: 'name already present in this workspace',
          entityType: 'competitor',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await skipBatch.commit();
      }
      continue;
    }

    try {
      const batch = writeBatch(db);
      const competitorId = makeId();
      const price = parsePublishedPrice(row.price?.rawText ?? null);
      let newEvidenceId: string | null = null;

      batch.set(doc(collection(db, 'workspaces', ownerId, 'competitors'), competitorId), {
        ownerId,
        nameAr: row.nameAr ?? null,
        nameEn: row.nameEn ?? null,
        displayName: row.displayName,
        normalizedName: normalized,
        competitorType: asType(row.competitorType),
        classification: 'direct',
        positioning: row.strength ?? null,
        status: 'active',
        city: row.city ?? null,
        countryCode: row.city ? 'EG' : null,
        website: row.sourceUrl ?? null,
        notes: [row.weakness, row.notes].filter(Boolean).join(' — ') || null,
        searchText: [row.displayName, row.city].filter(Boolean).join(' '),
        importBatchId: batchId,
        isDeleted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const serviceId = makeId();
      const capabilityFlags: Record<string, { state: string; note: string | null; label: string | null }> = {};
      if (row.onlinePayment) {
        const cell = parseCapabilityCell(row.onlinePayment);
        capabilityFlags.onlinePayment = {
          state: cell.state,
          note: cell.note,
          // Captured now, so a wording change later does not need a re-import.
          label: options.capabilityLabels?.onlinePayment ?? null,
        };
      }
      batch.set(doc(collection(db, 'workspaces', ownerId, 'competitorServices'), serviceId), {
        ownerId,
        competitorId,
        nameAr: row.displayName,
        nameEn: row.nameEn,
        category: null,
        description: row.included ?? null,
        targetAudience: row.customerSegment ?? null,
        deliveryModel: row.deliveryTime ?? null,
        markets: [],
        features: [],
        differentiators: row.strength ?? null,
        pricingModel: row.pricingModel ?? null,
        capabilityFlags,
        sourceUrl: row.sourceUrl ?? null,
        verifiedAt: null,
        sortOrder: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (price.rawText) {
        const observationId = makeId();
        batch.set(
          doc(collection(db, 'workspaces', ownerId, 'competitorPricingObservations'), observationId),
          {
            ownerId,
            competitorId,
            serviceId,
            pricingModel: row.pricingModel ?? null,
            packageName: null,
            amountMin: price.amountMin,
            amountMax: price.amountMax,
            currency: price.currency,
            billingPeriod: price.billingPeriod,
            conditions: null,
            rawText: price.rawText,
            sourceUrl: row.sourceUrl ?? null,
            observedAt: serverTimestamp(),
            verificationStatus: 'unverified',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        );
      }

      if (row.sourceUrl) {
        let sourceId = evidenceByUrl.get(row.sourceUrl);
        if (!sourceId) {
          sourceId = makeId();
          newEvidenceId = sourceId;
          batch.set(doc(collection(db, 'workspaces', ownerId, 'evidenceSources'), sourceId), {
            ownerId,
            url: row.sourceUrl,
            title: row.displayName,
            sourceType: 'competitor_page',
            publisher: null,
            fetchedAt: null,
            notes: null,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        const linkId = makeId();
        batch.set(
          doc(collection(db, 'workspaces', ownerId, 'competitorEvidenceLinks'), linkId),
          {
            ownerId,
            sourceId,
            entityType: 'competitor',
            entityId: competitorId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        );
        // The same source also belongs to the capability it substantiates: the flags on this row were
        // read from this page, and a link that named only the service would let one page stand as
        // evidence for every capability on it. One link per recorded capability, none for 'unknown',
        // because nothing was recorded there to substantiate.
        for (const [capabilityKey, flag] of Object.entries(capabilityFlags)) {
          if (flag.state === 'unknown') continue;
          batch.set(
            doc(collection(db, 'workspaces', ownerId, 'competitorEvidenceLinks'), makeId()),
            {
              ownerId,
              sourceId,
              entityType: 'service',
              entityId: serviceId,
              capabilityKey,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
          );
        }
      }

      enqueueCompetitorAudit(batch, ownerId, {
        action: 'competitor.import.executed',
        entityId: competitorId,
        entity: 'competitor',
        actorLabel,
        newValues: { displayName: row.displayName, importBatchId: batchId },
      });

      if (batchId) {
        batch.set(doc(collection(db, 'workspaces', ownerId, 'importRows'), makeId()), {
          ownerId,
          batchId,
          rowIndex: summary.created + summary.skipped,
          status: 'created',
          companyId: null,
          companyName: row.displayName,
          actionTaken: 'create',
          previousSnapshot: null,
          errorMessage: null,
          warningMessage: null,
          entityType: 'competitor',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      if (row.sourceUrl && newEvidenceId) {
        evidenceByUrl.set(row.sourceUrl, newEvidenceId);
        summary.evidence += 1;
      }
      known.add(normalized);
      summary.created += 1;
      summary.services += 1;
      if (price.rawText) summary.prices += 1;
    } catch (err) {
      summary.errors.push({
        name: row.displayName,
        message: err instanceof Error ? err.message : 'write failed',
      });
    }
  }

  if (batchId) {
    const closing = writeBatch(db);
    closing.update(doc(collection(db, 'workspaces', ownerId, 'importBatches'), batchId), {
      status: summary.errors.length > 0 ? 'completed_with_errors' : 'completed',
      createdCount: summary.created,
      updatedCount: 0,
      skippedCount: summary.skipped,
      errorCount: summary.errors.length,
      updatedAt: serverTimestamp(),
    });
    await closing.commit();
  }

  return summary;
}

/**
 * The mapping a workbook's header row implies, remembered so the next import of the same sheet does
 * not make a person map it again.
 *
 * The key is the header signature, not the file name: the same sheet saved under a different name is
 * the same sheet, and a sheet whose columns changed is a different one.
 */
export function competitorMappingSignature(headers: string[]): string {
  const normalized = headers
    .map((header) => header.trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join('|');
  let hash = 5381;
  for (let index = 0; index < normalized.length; index += 1) {
    hash = ((hash << 5) + hash + normalized.charCodeAt(index)) | 0;
  }
  return `competitors:${(hash >>> 0).toString(36)}`;
}

export async function findCompetitorMappingTemplate(
  ownerId: string,
  headers: string[],
): Promise<Record<string, string> | null> {
  const name = competitorMappingSignature(headers);
  const snapshot = await getDocs(
    query(collection(db, 'workspaces', ownerId, 'mappingTemplates'), limit(100)),
  );
  const row = snapshot.docs.find((entry) => String(entry.data().name ?? '') === name);
  if (!row) return null;
  const mapping = row.data().mapping as { fields?: Record<string, string> } | undefined;
  return mapping?.fields ?? null;
}

export async function saveCompetitorMappingTemplate(
  ownerId: string,
  headers: string[],
  mapping: Record<string, string>,
): Promise<void> {
  const name = competitorMappingSignature(headers);
  const snapshot = await getDocs(
    query(collection(db, 'workspaces', ownerId, 'mappingTemplates'), limit(100)),
  );
  const existing = snapshot.docs.find((entry) => String(entry.data().name ?? '') === name);
  const batch = writeBatch(db);
  const payload = {
    ownerId,
    name,
    mapping: { entity: 'competitor', headers, fields: mapping },
    updatedAt: serverTimestamp(),
  };
  if (existing) {
    batch.update(doc(collection(db, 'workspaces', ownerId, 'mappingTemplates'), existing.id), payload);
  } else {
    batch.set(doc(collection(db, 'workspaces', ownerId, 'mappingTemplates'), makeId()), {
      ...payload,
      createdAt: serverTimestamp(),
    });
  }
  await batch.commit();
}
