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
  updateDoc,
  where,
  writeBatch,
  type DbHandle,
  type DocumentData,
} from '@aqar/api-client';
import { enqueueCompetitorAudit } from './competitorAudit';
import { makeId, toDate } from './firestoreHelpers';
import { normalizeArabicText } from '@aqar/shared-utils';

/** The shared client is stateless; the handle is the token the Firestore-shaped API expects. */
const db: DbHandle = { kind: 'postgres-api' };
import type {
  CompetitorMarket,
  Competitor,
  CompetitorComparisonColumn,
  CompetitorDetail,
  CompetitorFinding,
  CompetitorOverview,
  CompetitorStatus,
  CompetitorType,
  MarketInsights,
} from './types';

/**
 * The competitor module's data layer.
 *
 * It speaks the same Firestore-shaped client the rest of the app uses, so reads and writes go
 * through the authenticated, workspace-scoped API and nothing here ever names a workspace the
 * server did not derive from the token.
 */

function col(ownerId: string, name: string) {
  return collection(db, 'workspaces', ownerId, name);
}

function mapCompetitor(id: string, d: DocumentData): Competitor {
  return {
    id,
    ownerId: String(d.ownerId ?? ''),
    nameAr: (d.nameAr as string | null) ?? null,
    nameEn: (d.nameEn as string | null) ?? null,
    displayName: String(d.displayName ?? d.nameAr ?? d.nameEn ?? id),
    normalizedName: String(d.normalizedName ?? ''),
    competitorType: (d.competitorType as CompetitorType) ?? 'other',
    classification: (d.classification as Competitor['classification']) ?? 'direct',
    positioning: (d.positioning as string | null) ?? null,
    status: (d.status as CompetitorStatus) ?? 'active',
    city: (d.city as string | null) ?? null,
    countryCode: (d.countryCode as string | null) ?? null,
    website: (d.website as string | null) ?? null,
    notes: (d.notes as string | null) ?? null,
    lastVerifiedAt: toDate(d.lastVerifiedAt),
    importBatchId: (d.importBatchId as string | null) ?? null,
    isDeleted: Boolean(d.isDeleted),
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt),
  };
}

export interface ListCompetitorsOptions {
  search?: string;
  status?: CompetitorStatus | 'all';
  competitorType?: CompetitorType | 'all';
  maxRows?: number;
}

/**
 * Compatibility read for callers that still expect a flat array. Keep the filters in
 * PostgreSQL and walk the server pages; filtering a capped client-side snapshot can hide
 * matching records that happen to sort after the first 500 rows.
 */
export async function listCompetitors(
  ownerId: string,
  options: ListCompetitorsOptions = {},
): Promise<Competitor[]> {
  const maxRows = Math.min(Math.max(options.maxRows ?? 200, 1), 500);
  const competitors: Competitor[] = [];
  let page = 1;

  while (competitors.length < maxRows) {
    const pageSize = Math.min(100, maxRows - competitors.length);
    const result = await listCompetitorsPage(ownerId, {
      search: options.search,
      status: options.status,
      competitorType: options.competitorType,
      page,
      pageSize,
    });
    competitors.push(...result.items);
    if (!result.hasMore) break;
    page += 1;
  }

  return competitors;
}

export async function getCompetitorDetail(
  ownerId: string,
  competitorId: string,
): Promise<CompetitorDetail> {
  const result = await callApi<{
    competitor: { id: string; data: DocumentData };
    services: Array<{ id: string; data: DocumentData }>;
    marketPresence: Array<{ id: string; data: DocumentData }>;
    markets?: CompetitorMarket[];
    digitalPresence: { id: string; data: DocumentData } | null;
    techClaims: Array<{ id: string; data: DocumentData }>;
    pricingObservations: Array<{ id: string; data: DocumentData }>;
    reviews: Array<{ id: string; data: DocumentData }>;
    companyLinks: Array<{
      id: string;
      companyId: string;
      companyName: string;
      relationshipType: string;
      confidence: string;
      notes: string | null;
    }>;
    findings: Array<{ id: string; data: DocumentData }>;
    evidence: Array<{
      id: string;
      url: string;
      title: string | null;
      sourceType: string | null;
      fetchedAt: string | null;
    }>;
  }>('competitor-detail', { id: competitorId, ownerId });

  return {
    competitor: mapCompetitor(result.competitor.id, result.competitor.data),
    services: result.services.map((entry) => ({
      id: entry.id,
      ownerId: String(entry.data.ownerId ?? ''),
      competitorId: String(entry.data.competitorId ?? ''),
      nameAr: (entry.data.nameAr as string | null) ?? null,
      nameEn: (entry.data.nameEn as string | null) ?? null,
      category: (entry.data.category as string | null) ?? null,
      description: (entry.data.description as string | null) ?? null,
      targetAudience: (entry.data.targetAudience as string | null) ?? null,
      deliveryModel: (entry.data.deliveryModel as string | null) ?? null,
      markets: (entry.data.markets as string[] | undefined) ?? [],
      features: (entry.data.features as string[] | undefined) ?? [],
      differentiators: (entry.data.differentiators as string | null) ?? null,
      pricingModel: (entry.data.pricingModel as string | null) ?? null,
      capabilityFlags:
        (entry.data.capabilityFlags as Record<string, { state: 'yes' | 'partial' | 'no' | 'unknown'; note: string | null }>) ?? {},
      sourceUrl: (entry.data.sourceUrl as string | null) ?? null,
      verifiedAt: toDate(entry.data.verifiedAt),
      sortOrder: Number(entry.data.sortOrder ?? 0),
    })),
    markets: result.markets ?? [],
    marketPresence: result.marketPresence.map((entry) => ({
      id: entry.id,
      competitorId: String(entry.data.competitorId ?? ''),
      countryId: (entry.data.countryId as string | null) ?? null,
      governorateId: (entry.data.governorateId as string | null) ?? null,
      cityId: (entry.data.cityId as string | null) ?? null,
      areaId: (entry.data.areaId as string | null) ?? null,
      businessSegment: (entry.data.businessSegment as string | null) ?? null,
      propertyCategory: (entry.data.propertyCategory as string | null) ?? null,
      customerSegment: (entry.data.customerSegment as string | null) ?? null,
      sourceUrl: (entry.data.sourceUrl as string | null) ?? null,
      observedAt: toDate(entry.data.observedAt),
    })),
    digitalPresence: result.digitalPresence
      ? {
          id: result.digitalPresence.id,
          competitorId: String(result.digitalPresence.data.competitorId ?? ''),
          websiteStatus: String(result.digitalPresence.data.websiteStatus ?? 'unknown'),
          hasBookingEngine: (result.digitalPresence.data.hasBookingEngine as 'yes' | 'partial' | 'no' | 'unknown') ?? 'unknown',
          onlinePayment: (result.digitalPresence.data.onlinePayment as 'yes' | 'partial' | 'no' | 'unknown') ?? 'unknown',
          partialPayment: (result.digitalPresence.data.partialPayment as 'yes' | 'partial' | 'no' | 'unknown') ?? 'unknown',
          guestPortal: (result.digitalPresence.data.guestPortal as 'yes' | 'partial' | 'no' | 'unknown') ?? 'unknown',
          mobileApp: (result.digitalPresence.data.mobileApp as 'yes' | 'partial' | 'no' | 'unknown') ?? 'unknown',
          channelManager: (result.digitalPresence.data.channelManager as 'yes' | 'partial' | 'no' | 'unknown') ?? 'unknown',
          social: (result.digitalPresence.data.social as Record<string, string> | undefined) ?? {},
          seoNotes: (result.digitalPresence.data.seoNotes as string | null) ?? null,
          mobileNotes: (result.digitalPresence.data.mobileNotes as string | null) ?? null,
          bookingFlowNotes: (result.digitalPresence.data.bookingFlowNotes as string | null) ?? null,
          sourceUrl: (result.digitalPresence.data.sourceUrl as string | null) ?? null,
          observedAt: toDate(result.digitalPresence.data.observedAt),
        }
      : null,
    techClaims: result.techClaims.map((entry) => ({
      id: entry.id,
      competitorId: String(entry.data.competitorId ?? ''),
      claim: String(entry.data.claim ?? ''),
      category: (entry.data.category as string | null) ?? null,
      sourceUrl: String(entry.data.sourceUrl ?? ''),
      observedAt: toDate(entry.data.observedAt),
      confidence: (entry.data.confidence as 'low' | 'medium' | 'high') ?? 'medium',
    })),
    pricingObservations: result.pricingObservations.map((entry) => ({
      id: entry.id,
      ownerId: String(entry.data.ownerId ?? ''),
      competitorId: String(entry.data.competitorId ?? ''),
      serviceId: (entry.data.serviceId as string | null) ?? null,
      pricingModel: (entry.data.pricingModel as string | null) ?? null,
      packageName: (entry.data.packageName as string | null) ?? null,
      amountMin: entry.data.amountMin === null || entry.data.amountMin === undefined ? null : Number(entry.data.amountMin),
      amountMax: entry.data.amountMax === null || entry.data.amountMax === undefined ? null : Number(entry.data.amountMax),
      currency: (entry.data.currency as string | null) ?? null,
      billingPeriod: (entry.data.billingPeriod as string | null) ?? null,
      conditions: (entry.data.conditions as string | null) ?? null,
      rawText: (entry.data.rawText as string | null) ?? null,
      sourceUrl: (entry.data.sourceUrl as string | null) ?? null,
      observedAt: toDate(entry.data.observedAt),
      verificationStatus: (entry.data.verificationStatus as 'unverified' | 'verified' | 'stale') ?? 'unverified',
      pageChanged: Boolean(entry.data.pageChangedAt),
      pageGone: entry.data.pageError === 'gone',
    })),
    reviews: result.reviews.map((entry) => ({
      id: entry.id,
      competitorId: String(entry.data.competitorId ?? ''),
      platform: String(entry.data.platform ?? ''),
      rating: entry.data.rating === null || entry.data.rating === undefined ? null : Number(entry.data.rating),
      reviewCount: entry.data.reviewCount === null || entry.data.reviewCount === undefined ? null : Number(entry.data.reviewCount),
      reviewDate: toDate(entry.data.reviewDate),
      reviewUrl: (entry.data.reviewUrl as string | null) ?? null,
      positiveThemes: (entry.data.positiveThemes as string[] | undefined) ?? [],
      negativeThemes: (entry.data.negativeThemes as string[] | undefined) ?? [],
      painPoints: (entry.data.painPoints as string[] | undefined) ?? [],
      notes: (entry.data.notes as string | null) ?? null,
      observedAt: toDate(entry.data.observedAt),
    })),
    companyLinks: result.companyLinks.map((link) => ({
      id: link.id,
      companyId: link.companyId,
      companyName: link.companyName,
      relationshipType: link.relationshipType,
      confidence: (link.confidence as 'low' | 'medium' | 'high') ?? 'medium',
      notes: link.notes,
    })),
    findings: result.findings.map((entry) => mapFinding(entry.id, entry.data)),
    evidence: result.evidence.map((entry) => ({
      id: entry.id,
      url: entry.url,
      title: entry.title,
      sourceType: entry.sourceType,
      fetchedAt: entry.fetchedAt ? new Date(entry.fetchedAt) : null,
    })),
  };
}

function mapFinding(id: string, d: DocumentData): CompetitorFinding {
  return {
    id,
    ownerId: String(d.ownerId ?? ''),
    kind: (d.kind as CompetitorFinding['kind']) ?? 'gap',
    title: String(d.title ?? ''),
    detail: (d.detail as string | null) ?? null,
    competitorId: (d.competitorId as string | null) ?? null,
    companyId: (d.companyId as string | null) ?? null,
    suggestedService: (d.suggestedService as string | null) ?? null,
    evidenceSourceIds: (d.evidenceSourceIds as string[] | undefined) ?? [],
    confidence: (d.confidence as 'low' | 'medium' | 'high') ?? 'medium',
    status: (d.status as CompetitorFinding['status']) ?? 'new',
    convertedOpportunityId: (d.convertedOpportunityId as string | null) ?? null,
    reviewedAt: toDate(d.reviewedAt),
    createdAt: toDate(d.createdAt),
  };
}

/** The market and the place in the header; empty strings read the whole workspace (BR-64). */
export type ListScope = { market?: string; place?: string };
const scopeOf = (scope: ListScope = {}) => ({
  ...(scope.market ? { market: scope.market } : {}),
  ...(scope.place ? { place: scope.place } : {}),
});

export async function getCompetitorOverview(ownerId: string, scope?: ListScope): Promise<CompetitorOverview> {
  return callApi<CompetitorOverview>('competitor-overview', { ownerId, ...scopeOf(scope) });
}

export async function compareCompetitors(
  ownerId: string,
  ids: string[],
): Promise<CompetitorComparisonColumn[]> {
  const result = await callApi<{ columns: CompetitorComparisonColumn[] }>('competitor-compare', {
    ownerId,
    ids,
  });
  return result.columns;
}

export async function getMarketInsights(ownerId: string, scope?: ListScope): Promise<MarketInsights> {
  return callApi<MarketInsights>('market-insights', { ownerId, ...scopeOf(scope) });
}

export interface CreateCompetitorInput {
  nameAr?: string | null;
  nameEn?: string | null;
  displayName?: string | null;
  competitorType?: CompetitorType;
  classification?: Competitor['classification'];
  status?: CompetitorStatus;
  city?: string | null;
  countryCode?: string | null;
  website?: string | null;
  notes?: string | null;
  positioning?: string | null;
}

export async function createCompetitor(
  ownerId: string,
  input: CreateCompetitorInput,
  actorLabel: string,
): Promise<string> {
  const id = makeId();
  const displayName =
    input.displayName?.trim() || input.nameAr?.trim() || input.nameEn?.trim() || '';
  const normalizedName = normalizeArabicText(displayName);
  const batch = writeBatch(db);
  batch.set(doc(col(ownerId, 'competitors'), id), {
    ownerId,
    nameAr: input.nameAr ?? null,
    nameEn: input.nameEn ?? null,
    displayName,
    normalizedName,
    competitorType: input.competitorType ?? 'other',
    classification: input.classification ?? 'direct',
    positioning: input.positioning ?? null,
    status: input.status ?? 'active',
    city: input.city ?? null,
    countryCode: input.countryCode ?? null,
    website: input.website ?? null,
    notes: input.notes ?? null,
    searchText: [displayName, input.city].filter(Boolean).join(' '),
    isDeleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  enqueueCompetitorAudit(batch, ownerId, {
    action: 'competitor.created',
    entityId: id,
    entity: 'competitor',
    actorLabel,
    newValues: { displayName, status: input.status ?? 'active' },
  });
  await batch.commit();
  return id;
}

export async function updateCompetitor(
  ownerId: string,
  competitorId: string,
  changes: CreateCompetitorInput,
  actorLabel: string,
  previous: Record<string, unknown> | null = null,
): Promise<void> {
  const batch = writeBatch(db);
  const payload: DocumentData = { ...changes, updatedAt: serverTimestamp() };
  if (changes.displayName || changes.nameAr || changes.nameEn) {
    const displayName =
      changes.displayName?.trim() || changes.nameAr?.trim() || changes.nameEn?.trim() || '';
    payload.displayName = displayName;
    payload.normalizedName = normalizeArabicText(displayName);
  }
  batch.update(doc(col(ownerId, 'competitors'), competitorId), payload);
  enqueueCompetitorAudit(batch, ownerId, {
    action: 'competitor.updated',
    entityId: competitorId,
    entity: 'competitor',
    actorLabel,
    previousValues: previous,
    newValues: changes as Record<string, unknown>,
    changedFields: Object.keys(changes),
  });
  await batch.commit();
}

/** Archive is a soft delete, the same convention the CRM uses for its own records. */
export async function archiveCompetitor(
  ownerId: string,
  competitorId: string,
  actorLabel: string,
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(col(ownerId, 'competitors'), competitorId), {
    isDeleted: true,
    deletedAt: serverTimestamp(),
    status: 'archived',
    updatedAt: serverTimestamp(),
  });
  enqueueCompetitorAudit(batch, ownerId, {
    action: 'competitor.archived',
    entityId: competitorId,
    entity: 'competitor',
    actorLabel,
  });
  await batch.commit();
}

export async function listCompetitorFindings(
  ownerId: string,
  status?: CompetitorFinding['status'],
): Promise<CompetitorFinding[]> {
  const snap = await getDocs(
    query(col(ownerId, 'competitorFindings'), orderBy('createdAt', 'desc'), limit(200)),
  );
  return snap.docs
    .map((entry) => mapFinding(entry.id, entry.data()))
    .filter((finding) => (status ? finding.status === status : true));
}

export async function reviewFinding(
  ownerId: string,
  findingId: string,
  status: CompetitorFinding['status'],
  actorLabel: string,
  convertedOpportunityId?: string,
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(col(ownerId, 'competitorFindings'), findingId), {
    status,
    convertedOpportunityId: convertedOpportunityId ?? null,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  enqueueCompetitorAudit(batch, ownerId, {
    action: status === 'converted' ? 'competitor.finding.converted' : 'competitor.finding.reviewed',
    entityId: findingId,
    entity: 'finding',
    actorLabel,
    newValues: { status, convertedOpportunityId: convertedOpportunityId ?? null },
  });
  await batch.commit();
}

/** Counts for a badge without pulling rows. */
export async function countCompetitors(ownerId: string): Promise<number> {
  const snap = await getDocs(query(col(ownerId, 'competitors'), where('isDeleted', '==', false)));
  return snap.docs.length;
}

export async function setCompetitorLastVerified(
  ownerId: string,
  competitorId: string,
  when: Date,
): Promise<void> {
  await updateDoc(doc(col(ownerId, 'competitors'), competitorId), {
    lastVerifiedAt: when,
    updatedAt: serverTimestamp(),
  });
}

export async function getCompetitorRecord(
  ownerId: string,
  competitorId: string,
): Promise<Competitor | null> {
  const snap = await getDoc(doc(col(ownerId, 'competitors'), competitorId));
  return snap.exists() ? mapCompetitor(snap.id, snap.data() ?? {}) : null;
}

export async function addCompetitorService(
  ownerId: string,
  competitorId: string,
  input: Record<string, unknown>,
  actorLabel: string,
): Promise<string> {
  const id = makeId();
  const batch = writeBatch(db);
  batch.set(doc(col(ownerId, 'competitorServices'), id), {
    ownerId,
    competitorId,
    ...input,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  enqueueCompetitorAudit(batch, ownerId, {
    action: 'competitor.service.changed',
    entityId: id,
    entity: 'service',
    actorLabel,
    newValues: { competitorId },
  });
  await batch.commit();
  return id;
}

export async function addPricingObservation(
  ownerId: string,
  competitorId: string,
  input: Record<string, unknown>,
  actorLabel: string,
): Promise<string> {
  const id = makeId();
  const batch = writeBatch(db);
  batch.set(doc(col(ownerId, 'competitorPricingObservations'), id), {
    ownerId,
    competitorId,
    ...input,
    observedAt: input.observedAt ?? serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  enqueueCompetitorAudit(batch, ownerId, {
    action: 'competitor.pricing.observed',
    entityId: id,
    entity: 'pricing',
    actorLabel,
    newValues: { competitorId, rawText: input.rawText ?? null },
  });
  await batch.commit();
  return id;
}

export async function linkCompetitorToCompany(
  ownerId: string,
  competitorId: string,
  companyId: string,
  relationshipType: string,
  actorLabel: string,
): Promise<string> {
  const id = makeId();
  const batch = writeBatch(db);
  batch.set(doc(col(ownerId, 'competitorCompanyLinks'), id), {
    ownerId,
    competitorId,
    companyId,
    relationshipType,
    confidence: 'medium',
    notes: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  enqueueCompetitorAudit(batch, ownerId, {
    action: 'competitor.company.linked',
    entityId: id,
    entity: 'link',
    actorLabel,
    newValues: { competitorId, companyId, relationshipType },
  });
  await batch.commit();
  return id;
}

/**
 * The company that built a hotel's website, recorded by a person.
 *
 * One company has one implementing competitor, so setting a new one updates the existing row
 * instead of adding a second. Nothing here infers a link: every row starts with someone naming it.
 */
export interface WebsiteBuilderLink {
  linkId: string;
  competitorId: string;
  competitorName: string;
}

const BUILT_WEBSITE = 'built_website';

export async function getCompanyWebsiteBuilder(
  ownerId: string,
  companyId: string,
): Promise<WebsiteBuilderLink | null> {
  const snap = await getDocs(
    query(
      col(ownerId, 'competitorCompanyLinks'),
      where('companyId', '==', companyId),
      limit(20),
    ),
  );
  const row = snap.docs.find(
    (entry) => (entry.data().relationshipType as string) === BUILT_WEBSITE,
  );
  if (!row) return null;
  const competitorId = String(row.data().competitorId ?? '');
  const competitor = await getDoc(doc(col(ownerId, 'competitors'), competitorId));
  const data = competitor.exists() ? competitor.data() : null;
  return {
    linkId: row.id,
    competitorId,
    competitorName: String(data?.displayName ?? competitorId),
  };
}

export async function setCompanyWebsiteBuilder(
  ownerId: string,
  companyId: string,
  competitorId: string,
  actorLabel: string,
): Promise<string> {
  const existing = await getDocs(
    query(
      col(ownerId, 'competitorCompanyLinks'),
      where('companyId', '==', companyId),
      limit(20),
    ),
  );
  const rows = existing.docs.filter(
    (entry) => (entry.data().relationshipType as string) === BUILT_WEBSITE,
  );
  const keep = rows[0];
  const batch = writeBatch(db);

  if (keep) {
    batch.update(doc(col(ownerId, 'competitorCompanyLinks'), keep.id), {
      competitorId,
      confidence: 'confirmed',
      updatedAt: serverTimestamp(),
    });
    // A company has one implementing competitor; any duplicate left by an older write goes.
    rows.slice(1).forEach((entry) => {
      batch.delete(doc(col(ownerId, 'competitorCompanyLinks'), entry.id));
    });
  } else {
    batch.set(doc(col(ownerId, 'competitorCompanyLinks'), makeId()), {
      ownerId,
      competitorId,
      companyId,
      relationshipType: BUILT_WEBSITE,
      confidence: 'confirmed',
      notes: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  enqueueCompetitorAudit(batch, ownerId, {
    action: 'competitor.company.linked',
    entityId: keep?.id ?? competitorId,
    entity: 'link',
    actorLabel,
    newValues: { competitorId, companyId, relationshipType: BUILT_WEBSITE },
  });
  await batch.commit();
  return keep?.id ?? competitorId;
}

export async function removeCompanyWebsiteBuilder(
  ownerId: string,
  linkId: string,
  actorLabel: string,
): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(col(ownerId, 'competitorCompanyLinks'), linkId));
  enqueueCompetitorAudit(batch, ownerId, {
    action: 'competitor.company.unlinked',
    entityId: linkId,
    entity: 'link',
    actorLabel,
    previousValues: { linkId },
  });
  await batch.commit();
}

/** How many competitors actually offer each capability, counted from stored flags. */
export async function getCapabilityCoverage(
  ownerId: string,
): Promise<Array<{ capability: string; yes: number; partial: number; no: number; unknown: number; total: number; evidenceSourceIds?: string[] }>> {
  const result = await callApi<{
    capabilities: Array<{
      capability: string;
      yes: number;
      partial: number;
      no: number;
      unknown: number;
      total: number;
      evidenceSourceIds?: string[];
    }>
  }>('competitor-capability-coverage', { ownerId });
  return result.capabilities ?? [];
}

/**
 * Writes the findings a detection run produced.
 *
 * They land as `new`, which is the review state that says a machine suggested this and nobody has
 * looked at it. Nothing here approves, converts or touches an opportunity.
 */
export async function createFindings(
  ownerId: string,
  candidates: Array<{
    kind: CompetitorFinding['kind'];
    title: string;
    detail: string;
    confidence: CompetitorFinding['confidence'];
    evidenceSourceIds: string[];
  }>,
  actorLabel: string,
): Promise<string[]> {
  if (candidates.length === 0) return [];
  const batch = writeBatch(db);
  const ids: string[] = [];
  for (const candidate of candidates) {
    const id = makeId();
    ids.push(id);
    batch.set(doc(col(ownerId, 'competitorFindings'), id), {
      ownerId,
      kind: candidate.kind,
      title: candidate.title,
      detail: candidate.detail,
      competitorId: null,
      companyId: null,
      suggestedService: null,
      evidenceSourceIds: candidate.evidenceSourceIds,
      confidence: candidate.confidence,
      status: 'new',
      convertedOpportunityId: null,
      reviewedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    enqueueCompetitorAudit(batch, ownerId, {
      action: 'competitor.finding.created',
      entityId: id,
      entity: 'finding',
      actorLabel,
      newValues: { kind: candidate.kind, confidence: candidate.confidence },
    });
  }
  await batch.commit();
  return ids;
}

export interface CompetitorsPageParams {
  search?: string;
  status?: CompetitorStatus | 'all';
  competitorType?: CompetitorType | 'all';
  city?: string;
  /** A country, a region, or one direction of a country, as the header picks it. */
  place?: string;
  /** A market of the tree; competitors with no market recorded stay in every one (BR-71). */
  market?: string;
  page?: number;
  pageSize?: number;
}

export interface CompetitorsPageResult {
  items: Competitor[];
  totalCount: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

/**
 * One page of the directory, filtered and paged by the server.
 *
 * The client never filters a full workspace in the browser: the predicates and the search
 * normalisation run in SQL, so the page a person sees is the page the database returned.
 */
export async function listCompetitorsPage(
  ownerId: string,
  params: CompetitorsPageParams = {},
): Promise<CompetitorsPageResult> {
  const result = await callApi<{
    items: Array<{ id: string; data: DocumentData }>;
    totalCount: number;
    page: number;
    pageSize: number;
    hasMore: boolean;
  }>('competitors-page', {
    ownerId,
    filters: {
      search: params.search ?? '',
      status: params.status ?? 'all',
      competitorType: params.competitorType ?? 'all',
      city: params.city ?? '',
      place: params.place ?? '',
      market: params.market ?? '',
    },
    page: params.page ?? 1,
    pageSize: params.pageSize ?? 25,
  });
  return {
    items: (result.items ?? []).map((entry) => mapCompetitor(entry.id, entry.data)),
    totalCount: Number(result.totalCount ?? 0),
    page: Number(result.page ?? 1),
    pageSize: Number(result.pageSize ?? 25),
    hasMore: Boolean(result.hasMore),
  };
}

/** Replace the markets a competitor works in; an empty list clears them (BR-71). */
export async function setCompetitorMarkets(competitorId: string, sectorIds: string[]): Promise<CompetitorMarket[]> {
  const result = await callApi<{ markets: CompetitorMarket[] }>('competitor-markets-set', { competitorId, sectorIds });
  return result.markets ?? [];
}
