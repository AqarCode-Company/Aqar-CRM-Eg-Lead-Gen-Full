import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type DocumentData,
  type DbHandle,
} from '@aqar/api-client';
const db: DbHandle = { kind: 'postgres-api' };
import { enqueueCompetitorAudit } from './competitorAudit';
import { makeId, toDate } from './firestoreHelpers';
import { normalizeArabicText } from '@aqar/shared-utils';
import type {
  Competitor,
  CompetitorStatus,
  CompetitorType,
} from './websiteBuilderTypes';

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

/** The directory read: newest first, filtered server-side where the filter is a column. */
export async function listCompetitors(
  ownerId: string,
  options: ListCompetitorsOptions = {},
): Promise<Competitor[]> {
  const maxRows = Math.min(Math.max(options.maxRows ?? 200, 1), 500);
  const snap = await getDocs(
    query(col(ownerId, 'competitors'), orderBy('updatedAt', 'desc'), limit(maxRows)),
  );
  const search = normalizeArabicText(options.search ?? '');
  return snap.docs
    .map((entry) => mapCompetitor(entry.id, entry.data()))
    .filter((competitor) => !competitor.isDeleted)
    .filter((competitor) => options.status && options.status !== 'all'
      ? competitor.status === options.status
      : true)
    .filter((competitor) => options.competitorType && options.competitorType !== 'all'
      ? competitor.competitorType === options.competitorType
      : true)
    .filter((competitor) =>
      search
        ? normalizeArabicText(
            [competitor.displayName, competitor.nameAr, competitor.nameEn, competitor.city]
              .filter(Boolean)
              .join(' '),
          ).includes(search)
        : true,
    );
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
