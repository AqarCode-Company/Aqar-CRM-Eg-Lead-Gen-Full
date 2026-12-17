import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  writeBatch,
} from './pgClient';
import { db } from '../firebase/config';
import { enqueueCompetitorAudit } from './competitorAudit';
import { makeId } from './firestoreHelpers';
import { normalizeArabicText } from '../lib/normalization';
import { parseCapabilityCell, parsePublishedPrice } from '../lib/competitorImport';
import type { ParsedCompetitorRow } from '../lib/competitorImport';
import type { CompetitorType } from '../types/competitor';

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
  options: { importBatchId?: string | null; existingNames?: string[]; capabilityLabels?: Record<string, string> } = {},
): Promise<CompetitorImportSummary> {
  const summary: CompetitorImportSummary = {
    created: 0,
    skipped: 0,
    services: 0,
    prices: 0,
    evidence: 0,
    errors: [],
  };

  // Names already in the workspace, so a re-import does not double a competitor.
  const known = new Set((options.existingNames ?? []).map((name) => normalizeArabicText(name)));
  const snapshot = await getDocs(query(collection(db, 'workspaces', ownerId, 'competitors'), limit(500)));
  snapshot.docs.forEach((entry) => {
    const data = entry.data();
    const name = String(data.normalizedName ?? data.displayName ?? '');
    if (name) known.add(normalizeArabicText(name));
  });

  // Existing evidence URLs, so a shared source is reused instead of colliding on the unique index.
  const evidenceByUrl = new Map<string, string>();
  const evidenceSnapshot = await getDocs(
    query(collection(db, 'workspaces', ownerId, 'evidenceSources'), limit(500)),
  );
  evidenceSnapshot.docs.forEach((entry) => {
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
      continue;
    }

    try {
      const batch = writeBatch(db);
      const competitorId = makeId();
      const price = parsePublishedPrice(row.price?.rawText ?? null);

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
        importBatchId: options.importBatchId ?? null,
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
      summary.services += 1;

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
        summary.prices += 1;
      }

      if (row.sourceUrl) {
        let sourceId = evidenceByUrl.get(row.sourceUrl);
        if (!sourceId) {
          sourceId = makeId();
          evidenceByUrl.set(row.sourceUrl, sourceId);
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
          summary.evidence += 1;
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
      }

      enqueueCompetitorAudit(batch, ownerId, {
        action: 'competitor.import.executed',
        entityId: competitorId,
        entity: 'competitor',
        actorLabel,
        newValues: { displayName: row.displayName, importBatchId: options.importBatchId ?? null },
      });

      await batch.commit();
      known.add(normalized);
      summary.created += 1;
    } catch (err) {
      summary.errors.push({
        name: row.displayName,
        message: err instanceof Error ? err.message : 'write failed',
      });
    }
  }

  return summary;
}
