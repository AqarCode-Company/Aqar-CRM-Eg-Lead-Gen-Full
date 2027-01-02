import { collection, doc, getDoc, serverTimestamp, setDoc, writeBatch, type DbHandle } from '@aqar/api-client';
import { readWholeCollection } from './firestoreHelpers';
import { workspaceCreateFields } from './integrity';
const db: DbHandle = { kind: 'postgres-api' };
import { handleFirestoreError, OperationType } from './firestoreErrors';
import { normalizeArabicText } from '@aqar/shared-utils';
import { SEED_REGIONS } from './seedRegions';
import type { StageOutcomeType, Workspace } from './types';

export const CURRENT_SEED_VERSION = 3;

interface SeedSector {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  sortOrder: number;
}

interface SeedCountry {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  currency: string;
  callingCode: string;
  timezone: string;
}


interface SeedStageTemplate {
  code: string;
  nameAr: string;
  nameEn: string;
  position: number;
  outcomeType: StageOutcomeType;
}

/**
 * The document id a seed row is written under for one workspace.
 *
 * `crm.*` primary keys are `id` alone, and `api/_lib/db.ts` refuses an insert whose id another
 * workspace already owns (`WORKSPACE_CONFLICT`). Shared constant ids therefore let the first
 * workspace to seed take ownership of `sec_hotels` and stop every later workspace from finishing
 * its bootstrap. Qualifying with the workspace keeps the ids readable and makes them unique by
 * construction. `db/migrations/0039_tenant_seed_ids.sql` rewrites the rows seeded before this
 * change into the same `<workspace_id>_<seed_id>` shape.
 */
export function seedDocumentId(ownerId: string, baseId: string): string {
  return `${ownerId}_${baseId}`;
}
export const SEED_SECTORS: SeedSector[] = [
  { id: 'sec_hotels', code: 'hotels', nameAr: 'الفنادق والضيافة', nameEn: 'Hotels & Hospitality', sortOrder: 1 },
  { id: 'sec_real_estate', code: 'real_estate', nameAr: 'العقارات', nameEn: 'Real Estate', sortOrder: 2 },
  { id: 'sec_travel', code: 'travel', nameAr: 'السياحة والسفر', nameEn: 'Travel & Tourism', sortOrder: 3 },
  { id: 'sec_services', code: 'services', nameAr: 'الخدمات', nameEn: 'Services', sortOrder: 4 },
  { id: 'sec_decoration', code: 'decoration', nameAr: 'الديكور والتشطيبات', nameEn: 'Decoration & Interior', sortOrder: 5 },
  { id: 'sec_maintenance', code: 'maintenance', nameAr: 'الصيانة والتشغيل', nameEn: 'Maintenance', sortOrder: 6 },
  { id: 'sec_venues_events', code: 'venues_events', nameAr: 'الوجهات والفعاليات', nameEn: 'Venues & Events', sortOrder: 7 },
];

const SEED_COUNTRIES: SeedCountry[] = [
  { id: 'ctr_eg', code: 'EG', nameAr: 'مصر', nameEn: 'Egypt', currency: 'EGP', callingCode: '+20', timezone: 'Africa/Cairo' },
  { id: 'ctr_sa', code: 'SA', nameAr: 'السعودية', nameEn: 'Saudi Arabia', currency: 'SAR', callingCode: '+966', timezone: 'Asia/Riyadh' },
];

export const DEFAULT_PIPELINE_STAGES: SeedStageTemplate[] = [
  { code: 'new', nameAr: 'جديد', nameEn: 'New', position: 1, outcomeType: 'open' },
  { code: 'contacted', nameAr: 'تم التواصل', nameEn: 'Contacted', position: 2, outcomeType: 'open' },
  { code: 'qualified', nameAr: 'مؤهل', nameEn: 'Qualified', position: 3, outcomeType: 'open' },
  { code: 'proposal_demo', nameAr: 'عرض سعر / ديمو', nameEn: 'Proposal / Demo', position: 4, outcomeType: 'open' },
  { code: 'negotiation', nameAr: 'تفاوض', nameEn: 'Negotiation', position: 5, outcomeType: 'open' },
  { code: 'won', nameAr: 'تم الفوز', nameEn: 'Won', position: 6, outcomeType: 'won' },
  { code: 'lost', nameAr: 'خسارة', nameEn: 'Lost', position: 7, outcomeType: 'lost' },
  { code: 'deferred', nameAr: 'مؤجل', nameEn: 'Deferred', position: 8, outcomeType: 'deferred' },
];

const SEED_SOURCES = [
  { id: 'src_referral', code: 'referral', nameAr: 'ترشيح', nameEn: 'Referral' },
  { id: 'src_booking', code: 'booking', nameAr: 'بوكينج', nameEn: 'Booking' },
  { id: 'src_google_maps', code: 'google_maps', nameAr: 'خرائط جوجل', nameEn: 'Google Maps' },
  { id: 'src_facebook', code: 'facebook', nameAr: 'فيسبوك', nameEn: 'Facebook' },
  { id: 'src_instagram', code: 'instagram', nameAr: 'إنستغرام', nameEn: 'Instagram' },
  { id: 'src_walk_in', code: 'walk_in', nameAr: 'زيارة مباشرة', nameEn: 'Walk-in' },
  { id: 'src_import', code: 'import', nameAr: 'استيراد بيانات', nameEn: 'Import' },
  { id: 'src_other', code: 'other', nameAr: 'أخرى', nameEn: 'Other' },
];

const SEED_TAGS = [
  { id: 'tag_no_website', nameAr: 'بدون موقع', nameEn: 'No Website' },
  { id: 'tag_outdated_website', nameAr: 'موقع قديم', nameEn: 'Outdated Website' },
  { id: 'tag_online_booking', nameAr: 'حجز أونلاين', nameEn: 'Online Booking' },
  { id: 'tag_ota_only', nameAr: 'منصات حجز فقط', nameEn: 'OTA Only' },
  { id: 'tag_chain', nameAr: 'سلسلة فنادق', nameEn: 'Chain' },
  { id: 'tag_independent', nameAr: 'منشأة مستقلة', nameEn: 'Independent' },
  { id: 'tag_hot_lead', nameAr: 'فرصة ساخنة', nameEn: 'Hot Lead' },
];

/** A missing owner name is empty, never the words "null" or "undefined". */
function cleanOwnerName(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return '';
  return trimmed;
}

const inFlightWorkspaceSeeds = new Map<string, Promise<Workspace>>();

export async function ensureWorkspaceAndSeed(
  ownerId: string,
  ownerEmail: string,
  ownerName: string,
  forceReseed = false,
): Promise<Workspace> {
  if (!forceReseed) {
    const existing = inFlightWorkspaceSeeds.get(ownerId);
    if (existing) return existing;
  }
  const run = ensureWorkspaceAndSeedInternal(ownerId, ownerEmail, ownerName, forceReseed).finally(() => {
    if (inFlightWorkspaceSeeds.get(ownerId) === run) {
      inFlightWorkspaceSeeds.delete(ownerId);
    }
  });
  if (!forceReseed) {
    inFlightWorkspaceSeeds.set(ownerId, run);
  }
  return run;
}

async function ensureWorkspaceAndSeedInternal(
  ownerId: string,
  ownerEmail: string,
  ownerName: string,
  forceReseed = false,
): Promise<Workspace> {
  const wsRef = doc(db, 'workspaces', ownerId);
  try {
    const snap = await getDoc(wsRef);
    const now = serverTimestamp();
    const isNewWorkspace = !snap.exists();
    const data = isNewWorkspace
      ? {
          ...workspaceCreateFields({ ownerId, ownerEmail, ownerName }),
        }
      : (snap.data() as Record<string, unknown>);

    if (isNewWorkspace) {
      await setDoc(wsRef, {
        ...data,
        createdAt: now,
        updatedAt: now,
      }, { merge: true });
    }

    const storedSeedVersion =
      typeof data.seededVersion === 'number' ? data.seededVersion : 0;
    let resolvedSeedVersion = storedSeedVersion;

    if (forceReseed || storedSeedVersion < CURRENT_SEED_VERSION) {
      await seedReferenceCollections(ownerId);
      if (storedSeedVersion < CURRENT_SEED_VERSION) {
        await setDoc(
          wsRef,
          {
            seededVersion: CURRENT_SEED_VERSION,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
        resolvedSeedVersion = CURRENT_SEED_VERSION;
      }
    }

    // The initial snapshot plus the writes above are sufficient to construct the
    // workspace result. A final GET added another authenticated API + DB round trip
    // to every cold start without contributing new information.
    return {
      id: ownerId,
      ownerId: String(data.ownerId ?? ownerId),
      ownerEmail: String(data.ownerEmail ?? ownerEmail),
      // A workspace row written before the name was known can carry a real null, and String(null)
      // is the word "null", which then renders in the sidebar and the breadcrumb as if it were a
      // name. Empty is the honest value; every reader falls back on its own.
      ownerName: cleanOwnerName(data.ownerName),
      locale: data.locale === 'en' ? 'en' : 'ar',
      timezone: String(data.timezone || 'Africa/Cairo'),
      pageSize: typeof data.pageSize === 'number' ? data.pageSize : 50,
      seededVersion: resolvedSeedVersion || 1,
      createdAt: null,
      updatedAt: null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `workspaces/${ownerId}`);
  }
}

async function seedReferenceCollections(ownerId: string): Promise<void> {
  const [secSnap, ctrSnap, regSnap, stgSnap, srcSnap, tagSnap] = await Promise.all([
    // Every row: a capped read was treated as the complete set, so rows past the cap were judged
    // absent and seeded again over the top of what was already stored.
    readWholeCollection(collection(db, 'workspaces', ownerId, 'sectors')),
    readWholeCollection(collection(db, 'workspaces', ownerId, 'countries')),
    readWholeCollection(collection(db, 'workspaces', ownerId, 'regions')),
    readWholeCollection(collection(db, 'workspaces', ownerId, 'pipelineStages')),
    readWholeCollection(collection(db, 'workspaces', ownerId, 'sources')),
    readWholeCollection(collection(db, 'workspaces', ownerId, 'tags')),
  ]);

  const existingSectors = new Set(secSnap.docs.map((d) => d.id));
  const existingCountries = new Set(ctrSnap.docs.map((d) => d.id));
  const existingRegions = new Set(regSnap.docs.map((d) => d.id));
  const existingStages = new Set(stgSnap.docs.map((d) => d.id));
  const existingSources = new Set(srcSnap.docs.map((d) => d.id));
  const existingTags = new Set(tagSnap.docs.map((d) => d.id));

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  for (const s of SEED_SECTORS) {
    const sectorId = seedDocumentId(ownerId, s.id);
    if (!existingSectors.has(sectorId)) {
      ops.push((batch) => {
        batch.set(doc(collection(db, 'workspaces', ownerId, 'sectors'), sectorId), {
          ownerId,
          code: s.code,
          nameAr: s.nameAr,
          nameEn: s.nameEn,
          sortOrder: s.sortOrder,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }

    for (const st of DEFAULT_PIPELINE_STAGES) {
      const stageId = seedDocumentId(ownerId, `stg_${s.code}_${st.code}`);
      if (!existingStages.has(stageId)) {
        ops.push((batch) => {
          batch.set(doc(collection(db, 'workspaces', ownerId, 'pipelineStages'), stageId), {
            ownerId,
            sectorId,
            code: st.code,
            nameAr: st.nameAr,
            nameEn: st.nameEn,
            position: st.position,
            outcomeType: st.outcomeType,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
      }
    }
  }

  for (const c of SEED_COUNTRIES) {
    const countryId = seedDocumentId(ownerId, c.id);
    if (!existingCountries.has(countryId)) {
      ops.push((batch) => {
        batch.set(doc(collection(db, 'workspaces', ownerId, 'countries'), countryId), {
          ownerId,
          code: c.code,
          nameAr: c.nameAr,
          nameEn: c.nameEn,
          currency: c.currency,
          callingCode: c.callingCode,
          timezone: c.timezone,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  for (const r of SEED_REGIONS) {
    const regionId = seedDocumentId(ownerId, r.id);
    if (!existingRegions.has(regionId)) {
      ops.push((batch) => {
        batch.set(doc(collection(db, 'workspaces', ownerId, 'regions'), regionId), {
          ownerId,
          countryId: seedDocumentId(ownerId, r.countryId),
          parentId: r.parentId ? seedDocumentId(ownerId, r.parentId) : null,
          level: r.level,
          direction: r.direction ?? null,
          nameAr: r.nameAr,
          nameEn: r.nameEn,
          normalizedName: normalizeArabicText(`${r.nameAr} ${r.nameEn}`),
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  for (const src of SEED_SOURCES) {
    const sourceId = seedDocumentId(ownerId, src.id);
    if (!existingSources.has(sourceId)) {
      ops.push((batch) => {
        batch.set(doc(collection(db, 'workspaces', ownerId, 'sources'), sourceId), {
          ownerId,
          code: src.code,
          nameAr: src.nameAr,
          nameEn: src.nameEn,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  for (const tag of SEED_TAGS) {
    const tagId = seedDocumentId(ownerId, tag.id);
    if (!existingTags.has(tagId)) {
      ops.push((batch) => {
        batch.set(doc(collection(db, 'workspaces', ownerId, 'tags'), tagId), {
          ownerId,
          nameAr: tag.nameAr,
          nameEn: tag.nameEn,
          normalizedName: normalizeArabicText(`${tag.nameAr} ${tag.nameEn}`),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  if (ops.length === 0) return;

  // Commit in chunks of 400 (< 500 Firestore batch limit)
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    const chunk = ops.slice(i, i + 400);
    for (const apply of chunk) {
      apply(batch);
    }
    await batch.commit();
  }
}
