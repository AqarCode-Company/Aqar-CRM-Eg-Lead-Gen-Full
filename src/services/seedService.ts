import { collection, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, writeBatch } from './pgClient';
import { db } from '../firebase/config';
import { handleFirestoreError, OperationType } from '../firebase/errors';
import { normalizeArabicText } from '../lib/normalization';
import type { RegionLevel, StageOutcomeType, Workspace } from '../types/crm';

export const CURRENT_SEED_VERSION = 2;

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

interface SeedRegion {
  id: string;
  countryId: string;
  parentId: string | null;
  level: RegionLevel;
  nameAr: string;
  nameEn: string;
}

interface SeedStageTemplate {
  code: string;
  nameAr: string;
  nameEn: string;
  position: number;
  outcomeType: StageOutcomeType;
}

const SEED_SECTORS: SeedSector[] = [
  { id: 'sec_hotels', code: 'hotels', nameAr: 'الفنادق والضيافة', nameEn: 'Hotels & Hospitality', sortOrder: 1 },
  { id: 'sec_real_estate', code: 'real_estate', nameAr: 'العقارات', nameEn: 'Real Estate', sortOrder: 2 },
  { id: 'sec_travel', code: 'travel', nameAr: 'السياحة والسفر', nameEn: 'Travel & Tourism', sortOrder: 3 },
  { id: 'sec_services', code: 'services', nameAr: 'الخدمات', nameEn: 'Services', sortOrder: 4 },
  { id: 'sec_decoration', code: 'decoration', nameAr: 'الديكور والتشطيبات', nameEn: 'Decoration & Interior', sortOrder: 5 },
  { id: 'sec_maintenance', code: 'maintenance', nameAr: 'الصيانة والتشغيل', nameEn: 'Maintenance', sortOrder: 6 },
];

const SEED_COUNTRIES: SeedCountry[] = [
  { id: 'ctr_eg', code: 'EG', nameAr: 'مصر', nameEn: 'Egypt', currency: 'EGP', callingCode: '+20', timezone: 'Africa/Cairo' },
  { id: 'ctr_sa', code: 'SA', nameAr: 'السعودية', nameEn: 'Saudi Arabia', currency: 'SAR', callingCode: '+966', timezone: 'Asia/Riyadh' },
];

const EGYPT_GOVERNORATES: Array<{ id: string; ar: string; en: string }> = [
  { id: 'eg_gov_cairo', ar: 'القاهرة', en: 'Cairo' },
  { id: 'eg_gov_giza', ar: 'الجيزة', en: 'Giza' },
  { id: 'eg_gov_alexandria', ar: 'الإسكندرية', en: 'Alexandria' },
  { id: 'eg_gov_red_sea', ar: 'البحر الأحمر', en: 'Red Sea' },
  { id: 'eg_gov_south_sinai', ar: 'جنوب سيناء', en: 'South Sinai' },
  { id: 'eg_gov_north_sinai', ar: 'شمال سيناء', en: 'North Sinai' },
  { id: 'eg_gov_luxor', ar: 'الأقصر', en: 'Luxor' },
  { id: 'eg_gov_aswan', ar: 'أسوان', en: 'Aswan' },
  { id: 'eg_gov_matrouh', ar: 'مطروح', en: 'Matrouh' },
  { id: 'eg_gov_qalyubia', ar: 'القليوبية', en: 'Qalyubia' },
  { id: 'eg_gov_sharqia', ar: 'الشرقية', en: 'Sharqia' },
  { id: 'eg_gov_dakahlia', ar: 'الدقهلية', en: 'Dakahlia' },
  { id: 'eg_gov_beheira', ar: 'البحيرة', en: 'Beheira' },
  { id: 'eg_gov_gharbia', ar: 'الغربية', en: 'Gharbia' },
  { id: 'eg_gov_menoufia', ar: 'المنوفية', en: 'Menoufia' },
  { id: 'eg_gov_kafr_el_sheikh', ar: 'كفر الشيخ', en: 'Kafr El Sheikh' },
  { id: 'eg_gov_damietta', ar: 'دمياط', en: 'Damietta' },
  { id: 'eg_gov_port_said', ar: 'بورسعيد', en: 'Port Said' },
  { id: 'eg_gov_ismailia', ar: 'الإسماعيلية', en: 'Ismailia' },
  { id: 'eg_gov_suez', ar: 'السويس', en: 'Suez' },
  { id: 'eg_gov_fayoum', ar: 'الفيوم', en: 'Fayoum' },
  { id: 'eg_gov_beni_suef', ar: 'بني سويف', en: 'Beni Suef' },
  { id: 'eg_gov_minya', ar: 'المنيا', en: 'Minya' },
  { id: 'eg_gov_assiut', ar: 'أسيوط', en: 'Assiut' },
  { id: 'eg_gov_sohag', ar: 'سوهاج', en: 'Sohag' },
  { id: 'eg_gov_qena', ar: 'قنا', en: 'Qena' },
  { id: 'eg_gov_new_valley', ar: 'الوادي الجديد', en: 'New Valley' },
];

const EGYPT_CITIES: SeedRegion[] = [
  { id: 'eg_city_downtown', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'وسط البلد', nameEn: 'Downtown Cairo' },
  { id: 'eg_city_abdeen', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'عابدين', nameEn: 'Abdeen' },
  { id: 'eg_city_qasr_el_nil', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'قصر النيل', nameEn: 'Qasr El Nil' },
  { id: 'eg_city_talaat_harb', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'طلعت حرب', nameEn: 'Talaat Harb' },
  { id: 'eg_city_bab_el_louk', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'باب اللوق', nameEn: 'Bab El Louk' },
  { id: 'eg_city_garden_city', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'جاردن سيتي', nameEn: 'Garden City' },
  { id: 'eg_city_azbakeya', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'الأزبكية', nameEn: 'El Azbakeya' },
  { id: 'eg_city_ramses', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'رمسيس', nameEn: 'Ramses' },
  { id: 'eg_city_bulaq', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'بولاق', nameEn: 'Bulaq' },
  { id: 'eg_city_manial', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'منيل الروضة', nameEn: 'El Manial' },
  { id: 'eg_city_old_cairo', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'مصر القديمة', nameEn: 'Old Cairo' },
  { id: 'eg_city_heliopolis', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'مصر الجديدة', nameEn: 'Heliopolis' },
  { id: 'eg_city_shorouk', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'الشروق', nameEn: 'El Shorouk' },
  { id: 'eg_city_badr', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'بدر', nameEn: 'Badr City' },
  { id: 'eg_city_new_cairo', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'القاهرة الجديدة', nameEn: 'New Cairo' },
  { id: 'eg_city_nasr_city', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'مدينة نصر', nameEn: 'Nasr City' },
  { id: 'eg_city_maadi', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'المعادي', nameEn: 'Maadi' },
  { id: 'eg_city_zamalek', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'الزمالك', nameEn: 'Zamalek' },
  { id: 'eg_city_pyramids', countryId: 'ctr_eg', parentId: 'eg_gov_giza', level: 'city', nameAr: 'الهرم / نزلة السمان', nameEn: 'Pyramids / Nazlet El Samman' },
  { id: 'eg_city_dokki', countryId: 'ctr_eg', parentId: 'eg_gov_giza', level: 'city', nameAr: 'الدقي', nameEn: 'Dokki' },
  { id: 'eg_city_mohandessin', countryId: 'ctr_eg', parentId: 'eg_gov_giza', level: 'city', nameAr: 'المهندسين', nameEn: 'Mohandessin' },
  { id: 'eg_city_agouza', countryId: 'ctr_eg', parentId: 'eg_gov_giza', level: 'city', nameAr: 'العجوزة', nameEn: 'Agouza' },
  { id: 'eg_city_october', countryId: 'ctr_eg', parentId: 'eg_gov_giza', level: 'city', nameAr: '6 أكتوبر', nameEn: '6th of October' },
  { id: 'eg_city_sheikh_zayed', countryId: 'ctr_eg', parentId: 'eg_gov_giza', level: 'city', nameAr: 'الشيخ زايد', nameEn: 'Sheikh Zayed' },
  { id: 'eg_city_10th_ramadan', countryId: 'ctr_eg', parentId: 'eg_gov_sharqia', level: 'city', nameAr: 'العاشر من رمضان', nameEn: '10th of Ramadan' },
  { id: 'eg_city_hurghada', countryId: 'ctr_eg', parentId: 'eg_gov_red_sea', level: 'city', nameAr: 'الغردقة', nameEn: 'Hurghada' },
  { id: 'eg_city_el_gouna', countryId: 'ctr_eg', parentId: 'eg_gov_red_sea', level: 'area', nameAr: 'الجونة', nameEn: 'El Gouna' },
  { id: 'eg_city_sahl_hasheesh', countryId: 'ctr_eg', parentId: 'eg_gov_red_sea', level: 'area', nameAr: 'سهل حشيش', nameEn: 'Sahl Hasheesh' },
  { id: 'eg_city_marsa_alam', countryId: 'ctr_eg', parentId: 'eg_gov_red_sea', level: 'city', nameAr: 'مرسى علم', nameEn: 'Marsa Alam' },
  { id: 'eg_city_sharm', countryId: 'ctr_eg', parentId: 'eg_gov_south_sinai', level: 'city', nameAr: 'شرم الشيخ', nameEn: 'Sharm El Sheikh' },
  { id: 'eg_city_dahab', countryId: 'ctr_eg', parentId: 'eg_gov_south_sinai', level: 'city', nameAr: 'دهب', nameEn: 'Dahab' },
  { id: 'eg_city_north_coast', countryId: 'ctr_eg', parentId: 'eg_gov_matrouh', level: 'area', nameAr: 'الساحل الشمالي', nameEn: 'North Coast' },
  { id: 'eg_city_alamein', countryId: 'ctr_eg', parentId: 'eg_gov_matrouh', level: 'city', nameAr: 'العلمين الجديدة', nameEn: 'New Alamein' },
];

const SAUDI_REGIONS: SeedRegion[] = [
  { id: 'sa_gov_riyadh', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة الرياض', nameEn: 'Riyadh Province' },
  { id: 'sa_gov_makkah', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة مكة المكرمة', nameEn: 'Makkah Province' },
  { id: 'sa_gov_madinah', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة المدينة المنورة', nameEn: 'Madinah Province' },
  { id: 'sa_gov_eastern', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'المنطقة الشرقية', nameEn: 'Eastern Province' },
  { id: 'sa_gov_asir', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة عسير', nameEn: 'Asir Province' },
  { id: 'sa_gov_tabuk', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة تبوك', nameEn: 'Tabuk Province' },
  { id: 'sa_gov_qassim', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة القصيم', nameEn: 'Qassim Province' },
  { id: 'sa_gov_hail', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة حائل', nameEn: 'Hail Province' },
  { id: 'sa_gov_jazan', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة جازان', nameEn: 'Jazan Province' },
  { id: 'sa_gov_najran', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة نجران', nameEn: 'Najran Province' },
  { id: 'sa_gov_baha', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة الباحة', nameEn: 'Al Bahah Province' },
  { id: 'sa_gov_jouf', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة الجوف', nameEn: 'Al Jouf Province' },
  { id: 'sa_gov_northern', countryId: 'ctr_sa', parentId: null, level: 'governorate', nameAr: 'منطقة الحدود الشمالية', nameEn: 'Northern Borders' },
  { id: 'sa_city_riyadh', countryId: 'ctr_sa', parentId: 'sa_gov_riyadh', level: 'city', nameAr: 'الرياض', nameEn: 'Riyadh' },
  { id: 'sa_city_jeddah', countryId: 'ctr_sa', parentId: 'sa_gov_makkah', level: 'city', nameAr: 'جدة', nameEn: 'Jeddah' },
  { id: 'sa_city_makkah', countryId: 'ctr_sa', parentId: 'sa_gov_makkah', level: 'city', nameAr: 'مكة المكرمة', nameEn: 'Makkah' },
  { id: 'sa_city_taif', countryId: 'ctr_sa', parentId: 'sa_gov_makkah', level: 'city', nameAr: 'الطائف', nameEn: 'Taif' },
  { id: 'sa_city_madinah', countryId: 'ctr_sa', parentId: 'sa_gov_madinah', level: 'city', nameAr: 'المدينة المنورة', nameEn: 'Madinah' },
  { id: 'sa_city_alula', countryId: 'ctr_sa', parentId: 'sa_gov_madinah', level: 'city', nameAr: 'العلا', nameEn: 'AlUla' },
  { id: 'sa_city_dammam', countryId: 'ctr_sa', parentId: 'sa_gov_eastern', level: 'city', nameAr: 'الدمام', nameEn: 'Dammam' },
  { id: 'sa_city_khobar', countryId: 'ctr_sa', parentId: 'sa_gov_eastern', level: 'city', nameAr: 'الخبر', nameEn: 'Al Khobar' },
  { id: 'sa_city_abha', countryId: 'ctr_sa', parentId: 'sa_gov_asir', level: 'city', nameAr: 'أبها', nameEn: 'Abha' },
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

export async function ensureWorkspaceAndSeed(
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
          ownerId,
          ownerEmail,
          ownerName: ownerName || ownerEmail.split('@')[0] || 'Owner',
          locale: 'ar',
          timezone: 'Africa/Cairo',
          pageSize: 50,
          seededVersion: 0,
        }
      : (snap.data() as Record<string, unknown>);

    if (isNewWorkspace) {
      await setDoc(wsRef, {
        ...data,
        createdAt: now,
        updatedAt: now,
      });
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
    getDocs(query(collection(db, 'workspaces', ownerId, 'sectors'), limit(100))),
    getDocs(query(collection(db, 'workspaces', ownerId, 'countries'), limit(100))),
    getDocs(query(collection(db, 'workspaces', ownerId, 'regions'), limit(500))),
    getDocs(query(collection(db, 'workspaces', ownerId, 'pipelineStages'), limit(300))),
    getDocs(query(collection(db, 'workspaces', ownerId, 'sources'), limit(100))),
    getDocs(query(collection(db, 'workspaces', ownerId, 'tags'), limit(200))),
  ]);

  const existingSectors = new Set(secSnap.docs.map((d) => d.id));
  const existingCountries = new Set(ctrSnap.docs.map((d) => d.id));
  const existingRegions = new Set(regSnap.docs.map((d) => d.id));
  const existingStages = new Set(stgSnap.docs.map((d) => d.id));
  const existingSources = new Set(srcSnap.docs.map((d) => d.id));
  const existingTags = new Set(tagSnap.docs.map((d) => d.id));

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  for (const s of SEED_SECTORS) {
    if (!existingSectors.has(s.id)) {
      ops.push((batch) => {
        batch.set(doc(collection(db, 'workspaces', ownerId, 'sectors'), s.id), {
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
      const stageId = `stg_${s.code}_${st.code}`;
      if (!existingStages.has(stageId)) {
        ops.push((batch) => {
          batch.set(doc(collection(db, 'workspaces', ownerId, 'pipelineStages'), stageId), {
            ownerId,
            sectorId: s.id,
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
    if (!existingCountries.has(c.id)) {
      ops.push((batch) => {
        batch.set(doc(collection(db, 'workspaces', ownerId, 'countries'), c.id), {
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

  const allRegions: SeedRegion[] = [
    ...EGYPT_GOVERNORATES.map((g) => ({
      id: g.id,
      countryId: 'ctr_eg',
      parentId: null,
      level: 'governorate' as RegionLevel,
      nameAr: g.ar,
      nameEn: g.en,
    })),
    ...EGYPT_CITIES,
    ...SAUDI_REGIONS,
  ];

  for (const r of allRegions) {
    if (!existingRegions.has(r.id)) {
      ops.push((batch) => {
        batch.set(doc(collection(db, 'workspaces', ownerId, 'regions'), r.id), {
          ownerId,
          countryId: r.countryId,
          parentId: r.parentId,
          level: r.level,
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
    if (!existingSources.has(src.id)) {
      ops.push((batch) => {
        batch.set(doc(collection(db, 'workspaces', ownerId, 'sources'), src.id), {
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
    if (!existingTags.has(tag.id)) {
      ops.push((batch) => {
        batch.set(doc(collection(db, 'workspaces', ownerId, 'tags'), tag.id), {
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
