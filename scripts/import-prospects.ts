/**
 * Import both hotel-prospect workbooks straight into PostgreSQL.
 *
 * One pass, both countries: companies, one opportunity each in the initial
 * stage, contacts where the sheet gives a number, regions at governorate/area
 * (Egypt) or governorate/city (Saudi) level, and an import batch that records
 * every row.
 *
 * Rows are inserted in chunks with one multi-row statement per chunk inside one
 * transaction, because the per-row path took longer than a single command may
 * run. Ids are derived from the row, so re-running updates instead of
 * duplicating.
 *
 * Usage: npx tsx scripts/import-prospects.ts <egypt-dir> <saudi-dir> <workspace-id>
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';
import { pgConnectionOptions } from '../api/_lib/pgConnectionOptions.js';
import { normalizeArabicText, buildSearchText, buildSearchTokens } from '../src/lib/normalization';
import { normalizePhoneNumber } from '../src/lib/phone';
import { assertSeedIdsResolve, qualifiedSeedId, readSeedState } from './seedIds.js';

const [EG_DIR, SA_DIR, WORKSPACE] = [process.argv[2], process.argv[3], process.argv[4]];
if (!EG_DIR || !SA_DIR || !WORKSPACE) {
  console.error('Usage: npx tsx scripts/import-prospects.ts <egypt-dir> <saudi-dir> <workspace-id>');
  process.exit(1);
}

const dburl = process.env.DATABASE_URL || fs.readFileSync('/home/sandbox/.neon/dburl', 'utf8').trim();
const client = new pg.Client(pgConnectionOptions(dburl));

const NAMESPACE = '8f0c1a52-2f4a-4a1e-9d5f-aqarcodecrm0';
function stableId(key: string): string {
  const h = crypto.createHash('sha1').update(`${NAMESPACE}:${key}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const EG_TABS = [
  ['2.json', 'eg_gov_cairo', 'القاهرة', 'Cairo'],
  ['3.json', 'eg_gov_giza', 'الجيزة', 'Giza'],
  ['4.json', 'eg_gov_alexandria', 'الإسكندرية', 'Alexandria'],
  ['5.json', 'eg_gov_red_sea', 'البحر الأحمر', 'Red Sea'],
  ['6.json', 'eg_gov_south_sinai', 'جنوب سيناء', 'South Sinai'],
  ['7.json', 'eg_gov_north_sinai', 'شمال سيناء', 'North Sinai'],
  ['8.json', 'eg_gov_luxor', 'الأقصر', 'Luxor'],
  ['9.json', 'eg_gov_aswan', 'أسوان', 'Aswan'],
  ['10.json', 'eg_gov_matrouh', 'مطروح', 'Matrouh'],
  ['11.json', 'eg_gov_qalyubia', 'القليوبية', 'Qalyubia'],
  ['12.json', 'eg_gov_sharqia', 'الشرقية', 'Sharqia'],
  ['13.json', 'eg_gov_dakahlia', 'الدقهلية', 'Dakahlia'],
  ['14.json', 'eg_gov_beheira', 'البحيرة', 'Beheira'],
  ['15.json', 'eg_gov_gharbia', 'الغربية', 'Gharbia'],
  ['16.json', 'eg_gov_menoufia', 'المنوفية', 'Menoufia'],
  ['17.json', 'eg_gov_kafr_el_sheikh', 'كفر الشيخ', 'Kafr El Sheikh'],
  ['18.json', 'eg_gov_damietta', 'دمياط', 'Damietta'],
  ['19.json', 'eg_gov_port_said', 'بورسعيد', 'Port Said'],
  ['20.json', 'eg_gov_ismailia', 'الإسماعيلية', 'Ismailia'],
  ['21.json', 'eg_gov_suez', 'السويس', 'Suez'],
  ['22.json', 'eg_gov_fayoum', 'الفيوم', 'Fayoum'],
  ['23.json', 'eg_gov_beni_suef', 'بني سويف', 'Beni Suef'],
  ['24.json', 'eg_gov_minya', 'المنيا', 'Minya'],
  ['25.json', 'eg_gov_assiut', 'أسيوط', 'Assiut'],
  ['26.json', 'eg_gov_sohag', 'سوهاج', 'Sohag'],
  ['27.json', 'eg_gov_qena', 'قنا', 'Qena'],
  ['28.json', 'eg_gov_new_valley', 'الوادي الجديد', 'New Valley'],
] as const;

const SA_TABS = [
  ['2.json', 'sa_gov_makkah', 'منطقة مكة المكرمة', 'Makkah Province'],
  ['3.json', 'sa_gov_eastern', 'المنطقة الشرقية', 'Eastern Province'],
  ['4.json', 'sa_gov_madinah', 'منطقة المدينة المنورة', 'Madinah Province'],
  ['5.json', 'sa_gov_asir', 'منطقة عسير', 'Asir Province'],
  ['6.json', 'sa_gov_riyadh', 'منطقة الرياض', 'Riyadh Province'],
  ['7.json', 'sa_gov_qassim', 'منطقة القصيم', 'Qassim Province'],
  ['8.json', 'sa_gov_jouf', 'منطقة الجوف', 'Al Jouf Province'],
  ['9.json', 'sa_gov_tabuk', 'منطقة تبوك', 'Tabuk Province'],
  ['10.json', 'sa_gov_northern', 'منطقة الحدود الشمالية', 'Northern Borders'],
  ['11.json', 'sa_gov_hail', 'منطقة حائل', 'Hail Province'],
  ['12.json', 'sa_gov_jazan', 'منطقة جازان', 'Jazan Province'],
  ['13.json', 'sa_gov_baha', 'منطقة الباحة', 'Al Bahah Province'],
  ['14.json', 'sa_gov_najran', 'منطقة نجران', 'Najran Province'],
] as const;

const SA_CITIES: Record<string, { id: string; en: string }> = {
  'الرياض': { id: 'sa_city_riyadh', en: 'Riyadh' },
  'جدة': { id: 'sa_city_jeddah', en: 'Jeddah' },
  'مكة المكرمة': { id: 'sa_city_makkah', en: 'Makkah' },
  'الطائف': { id: 'sa_city_taif', en: 'Taif' },
  'المدينة المنورة': { id: 'sa_city_madinah', en: 'Madinah' },
  'العلا': { id: 'sa_city_alula', en: 'AlUla' },
  'الدمام': { id: 'sa_city_dammam', en: 'Dammam' },
  'الخبر': { id: 'sa_city_khobar', en: 'Al Khobar' },
  'أبها': { id: 'sa_city_abha', en: 'Abha' },
};

function cell(row: unknown[], index: number): string {
  const value = row[index];
  return value === null || value === undefined ? '' : String(value).trim();
}

function mapEgyptStatus(raw: string): string {
  const v = raw.trim();
  if (!v) return 'unknown';
  if (v.includes('OTA') || v.includes('بورتال')) return 'ota_only';
  if (v.includes('شغال')) return 'active';
  if (v.includes('قديم') || v.includes('واقع')) return 'outdated';
  if (v.includes('من غير موقع') || v.includes('دومين فاضي')) return 'none';
  if (v.includes('مش بيفتح') || v.includes('مقفول')) return 'none';
  return 'unknown';
}

function mapSaudiStatus(raw: string, hasWebsite: boolean): string {
  const v = raw.trim();
  if (!v) return hasWebsite ? 'active' : 'none';
  if (v.startsWith('شغال')) return 'active';
  if (v.includes('بطيء') || v.includes('تايم أوت')) return 'unknown';
  if (v.includes('بيرجع خطأ')) return 'outdated';
  if (v.includes('Booking')) return 'ota_only';
  if (v.includes('مفيش موقع') || v.includes('مش بيفتح') || v.includes('فاضية') || v.includes('باركِد')) return 'none';
  return 'unknown';
}

interface Prospect {
  countryId: string;
  governorateId: string;
  governorateAr: string;
  subName: string;        // area (Egypt) or city (Saudi)
  subLevel: 'area' | 'city';
  nameAr: string;
  propertyType: string | null;
  roomCount: number | null;
  phone: string | null;
  mobile: string | null;
  email: string | null;
  website: string | null;
  websiteStatus: string;
  address: string | null;
  notes: string | null;
  raw: Record<string, string>;
}

function readTab(dir: string, file: string): unknown[][] {
  const payload = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  return (payload.values ?? []) as unknown[][];
}

const prospects: Prospect[] = [];

for (const [file, governorateId, ar] of EG_TABS) {
  for (const row of readTab(EG_DIR, file).slice(1)) {
    const name = cell(row, 0);
    if (!name) continue;
    const rooms = Number(cell(row, 3).replace(/[^\d]/g, ''));
    prospects.push({
      countryId: 'ctr_eg',
      governorateId,
      governorateAr: ar,
      subName: cell(row, 1) || ar,
      subLevel: 'area',
      nameAr: name,
      propertyType: cell(row, 2) || null,
      roomCount: Number.isFinite(rooms) && rooms > 0 ? rooms : null,
      phone: cell(row, 4) || null,
      mobile: cell(row, 5) || null,
      email: cell(row, 12) || null,
      website: null,
      websiteStatus: mapEgyptStatus(cell(row, 7)),
      address: cell(row, 6) || null,
      notes: cell(row, 11) || null,
      raw: {
        name, area: cell(row, 1), type: cell(row, 2), rooms: cell(row, 3), phone: cell(row, 4),
        mobile: cell(row, 5), address: cell(row, 6), websiteStatus: cell(row, 7), ota: cell(row, 8),
        rating: cell(row, 9), reviews: cell(row, 10), notes: cell(row, 11), email: cell(row, 12),
        source: cell(row, 13),
      },
    });
  }
}

for (const [file, governorateId, ar] of SA_TABS) {
  for (const row of readTab(SA_DIR, file).slice(1)) {
    const name = cell(row, 0);
    const city = cell(row, 1);
    if (!name) continue;
    if (!city || /—/.test(name)) continue; // city band rows
    const rooms = Number(cell(row, 4).replace(/[^\d]/g, ''));
    const website = cell(row, 8) || null;
    prospects.push({
      countryId: 'ctr_sa',
      governorateId,
      governorateAr: ar,
      subName: city,
      subLevel: 'city',
      nameAr: name,
      propertyType: cell(row, 3) || null,
      roomCount: Number.isFinite(rooms) && rooms > 0 ? rooms : null,
      phone: cell(row, 6) || cell(row, 5) || null,
      mobile: cell(row, 6) || null,
      email: null,
      website,
      websiteStatus: mapSaudiStatus(cell(row, 9), Boolean(website)),
      address: cell(row, 7) || null,
      notes: cell(row, 13) || null,
      raw: {
        name, city, region: cell(row, 2), type: cell(row, 3), rooms: cell(row, 4), phone: cell(row, 5),
        mobile: cell(row, 6), address: cell(row, 7), website: cell(row, 8), websiteStatus: cell(row, 9),
        ota: cell(row, 10), rating: cell(row, 11), reviews: cell(row, 12), notes: cell(row, 13),
        source: cell(row, 14),
      },
    });
  }
}

/** One multi-row statement per chunk; ids conflict so a re-run updates. */
async function bulkInsert(table: string, columns: string[], rows: Array<Record<string, unknown>>, conflict: string) {
  const chunkSize = 400;
  for (let start = 0; start < rows.length; start += chunkSize) {
    const slice = rows.slice(start, start + chunkSize);
    const params: unknown[] = [];
    const tuples = slice.map((row) => `(${columns.map((column) => {
      params.push(row[column] ?? null);
      return `$${params.length}`;
    }).join(',')})`);
    await client.query(
      `insert into crm.${table} (${columns.join(', ')}) values ${tuples.join(', ')}
       on conflict (id) do update set ${conflict}`,
      params,
    );
  }
}

await client.connect();
await client.query('begin');

// Seed ids are workspace-qualified once 0039 has run; the guard below refuses to write bare ones.
const seedState = await readSeedState(client, WORKSPACE);
const P = seedState.prefix;
const COUNTRY_IDS = { ctr_eg: qualifiedSeedId(P, 'ctr_eg'), ctr_sa: qualifiedSeedId(P, 'ctr_sa') };
const SECTOR_ID = qualifiedSeedId(P, 'sec_hotels');
const SOURCE_ID = qualifiedSeedId(P, 'src_google_maps');
const regionId = (baseId: string) => qualifiedSeedId(P, baseId);
assertSeedIdsResolve(seedState, [
  ...Object.values(COUNTRY_IDS),
  SECTOR_ID,
  SOURCE_ID,
  ...EG_TABS.map(([, governorateId]) => regionId(governorateId)),
  ...SA_TABS.map(([, governorateId]) => regionId(governorateId)),
]);

await client.query(`insert into crm.workspaces (id, owner_id) values ($1, $1) on conflict (id) do nothing`, [WORKSPACE]);
await bulkInsert('countries', ['id', 'workspace_id', 'code', 'name_ar', 'name_en', 'currency', 'calling_code', 'timezone'], [
  { id: COUNTRY_IDS.ctr_eg, workspace_id: WORKSPACE, code: 'EG', name_ar: 'مصر', name_en: 'Egypt', currency: 'EGP', calling_code: '+20', timezone: 'Africa/Cairo' },
  { id: COUNTRY_IDS.ctr_sa, workspace_id: WORKSPACE, code: 'SA', name_ar: 'السعودية', name_en: 'Saudi Arabia', currency: 'SAR', calling_code: '+966', timezone: 'Asia/Riyadh' },
], 'code = excluded.code, name_ar = excluded.name_ar');
await client.query(
  `insert into crm.sectors (id, workspace_id, code, name_ar, name_en, sort_order)
   values ('${SECTOR_ID}', $1, 'hotels', 'الفنادق والضيافة', 'Hotels & Hospitality', 1)
   on conflict (id) do nothing`,
  [WORKSPACE],
);

// Governorates and the second level (areas in Egypt, cities in Saudi).
const regionRows: Array<Record<string, unknown>> = [];
const seenRegions = new Set<string>();
function addRegion(id: string, countryId: string, parentId: string | null, level: string, ar: string, en: string) {
  if (seenRegions.has(id)) return;
  seenRegions.add(id);
  regionRows.push({
    id: regionId(id), workspace_id: WORKSPACE, country_id: COUNTRY_IDS[countryId as 'ctr_eg' | 'ctr_sa'],
    parent_id: parentId ? regionId(parentId) : null, level,
    name_ar: ar, name_en: en, normalized_name: normalizeArabicText(ar),
  });
}
for (const [, governorateId, ar, en] of EG_TABS) addRegion(governorateId, 'ctr_eg', null, 'governorate', ar, en);
for (const [, governorateId, ar, en] of SA_TABS) addRegion(governorateId, 'ctr_sa', null, 'governorate', ar, en);

const subRegionId = new Map<string, string>();
for (const prospect of prospects) {
  const key = `${prospect.governorateId}|${normalizeArabicText(prospect.subName)}`;
  if (subRegionId.has(key)) continue;
  const seeded = prospect.countryId === 'ctr_sa' ? SA_CITIES[prospect.subName] : undefined;
  const id = seeded?.id
    ?? `${prospect.countryId === 'ctr_eg' ? 'eg_area' : 'sa_city'}_${crypto.createHash('sha1').update(key).digest('hex').slice(0, 10)}`;
  subRegionId.set(key, regionId(id));
  addRegion(id, prospect.countryId, prospect.governorateId, prospect.subLevel, prospect.subName, seeded?.en ?? prospect.subName);
}
await bulkInsert('regions', ['id', 'workspace_id', 'country_id', 'parent_id', 'level', 'name_ar', 'name_en', 'normalized_name'], regionRows,
  'name_ar = excluded.name_ar, parent_id = excluded.parent_id, normalized_name = excluded.normalized_name');

const batches: Array<Record<string, unknown>> = [];
const companyRows: Array<Record<string, unknown>> = [];
const opportunityRows: Array<Record<string, unknown>> = [];
const contactRows: Array<Record<string, unknown>> = [];
const importRowRows: Array<Record<string, unknown>> = [];
const perGovernorate: Record<string, number> = {};
const perCountry: Record<string, number> = {};
const duplicateNames: string[] = [];
const seenNames = new Set<string>();
const now = new Date().toISOString();

for (const countryId of ['ctr_eg', 'ctr_sa']) {
  const batchId = stableId(`import:${countryId}:2026-12-16`);
  batches.push({
    id: batchId, workspace_id: WORKSPACE, source_type: 'google_sheets',
    file_name: countryId === 'ctr_eg' ? 'Egypt hotel prospects (27 governorates)' : 'Saudi hotel prospects (13 regions)',
    file_hash: crypto.createHash('sha256').update(JSON.stringify(prospects.filter((p) => p.countryId === countryId))).digest('hex'),
    status: 'completed', total_rows: 0, created_count: 0, skipped_count: 0, updated_at: now,
  });

  let index = 0;
  let created = 0;
  let skipped = 0;
  for (const prospect of prospects) {
    if (prospect.countryId !== countryId) continue;
    index += 1;
    const norm = normalizeArabicText(prospect.nameAr);
    const dedupeKey = `${norm}|${countryId}`;
    if (seenNames.has(dedupeKey)) {
      skipped += 1;
      duplicateNames.push(`${prospect.nameAr} (${prospect.subName})`);
      importRowRows.push({
        id: stableId(`row:${batchId}:${index}`), workspace_id: WORKSPACE, batch_id: batchId, row_index: index,
        status: 'skipped', company_name: prospect.nameAr, action_taken: 'duplicate in file',
        previous_snapshot: JSON.stringify(prospect.raw), created_at: now,
      });
      continue;
    }
    seenNames.add(dedupeKey);

    const subId = subRegionId.get(`${prospect.governorateId}|${normalizeArabicText(prospect.subName)}`) ?? null;
    const companyId = stableId(`company:${dedupeKey}|${prospect.subName}`);
    const phoneSource = prospect.mobile || prospect.phone;
    const phone = normalizePhoneNumber(phoneSource, countryId === 'ctr_eg' ? 'EG' : 'SA');
    const rating = prospect.raw.rating;
    const reviews = prospect.raw.reviews;
    const notes = [prospect.notes, rating ? `تقييم Google: ${rating}${reviews ? ` (${reviews} مراجعة)` : ''}` : null]
      .filter(Boolean).join(' · ') || null;

    companyRows.push({
      id: companyId, workspace_id: WORKSPACE, name_ar: prospect.nameAr, name_en: null, normalized_name: norm,
      sector_id: SECTOR_ID, country_id: COUNTRY_IDS[countryId as 'ctr_eg' | 'ctr_sa'],
      governorate_id: regionId(prospect.governorateId),
      city_id: prospect.subLevel === 'city' ? subId : null,
      area_id: prospect.subLevel === 'area' ? subId : null,
      region_label: prospect.subName, property_type: prospect.propertyType, room_count: prospect.roomCount,
      address: prospect.address, phone: phoneSource, phone_e164: phone.e164, email: prospect.email,
      website: prospect.website, demo_url: null, website_status: prospect.websiteStatus, source_id: SOURCE_ID,
      tag_ids: '{}', current_stage_code: 'new', last_contact_at: null, next_action: null, next_action_due_at: null,
      notes, search_tokens: buildSearchTokens([prospect.nameAr, prospect.subName, prospect.propertyType, prospect.address, prospect.email]),
      search_text: buildSearchText([prospect.nameAr, prospect.subName, prospect.propertyType, prospect.address, prospect.email, phoneSource]),
      import_batch_id: batchId, is_deleted: false, created_at: now, updated_at: now,
    });

    if (phoneSource) {
      contactRows.push({
        id: stableId(`contact:${companyId}`), workspace_id: WORKSPACE, company_id: companyId,
        full_name: prospect.nameAr.slice(0, 160), job_title: null, phone: phoneSource, phone_e164: phone.e164,
        email: prospect.email, has_whatsapp: Boolean(prospect.mobile), preferred_language: 'ar', is_primary: true,
        notes: 'رقم المنشأة من ملف الاستيراد (لا يوجد اسم شخص في الملف)', is_deleted: false,
        created_at: now, updated_at: now,
      });
    }

    opportunityRows.push({
      id: stableId(`opportunity:${companyId}`), workspace_id: WORKSPACE, company_id: companyId,
      company_name: prospect.nameAr, sector_id: SECTOR_ID, title: `${prospect.nameAr} — Opportunity`.slice(0, 200),
      stage_code: 'new', stage_id: null, estimated_value: null,
      currency: countryId === 'ctr_eg' ? 'EGP' : 'SAR', probability: 10, lost_reason: null,
      deferred_until: null, next_action: null, next_action_due_at: null, notes: null, status: 'open',
      import_batch_id: batchId, is_deleted: false, created_at: now, updated_at: now,
    });

    importRowRows.push({
      id: stableId(`row:${batchId}:${index}`), workspace_id: WORKSPACE, batch_id: batchId, row_index: index,
      status: 'created', company_id: companyId, company_name: prospect.nameAr,
      action_taken: 'company created with opportunity', previous_snapshot: JSON.stringify(prospect.raw), created_at: now,
    });

    created += 1;
    perGovernorate[prospect.governorateAr] = (perGovernorate[prospect.governorateAr] ?? 0) + 1;
    perCountry[countryId] = (perCountry[countryId] ?? 0) + 1;
  }

  const batch = batches.find((item) => item.id === batchId)!;
  batch.total_rows = index;
  batch.created_count = created;
  batch.skipped_count = skipped;
}

await bulkInsert('companies', Object.keys(companyRows[0]), companyRows,
  `name_ar = excluded.name_ar, normalized_name = excluded.normalized_name, governorate_id = excluded.governorate_id,
   city_id = excluded.city_id, area_id = excluded.area_id, region_label = excluded.region_label,
   property_type = excluded.property_type, room_count = excluded.room_count, address = excluded.address,
   phone = excluded.phone, phone_e164 = excluded.phone_e164, email = excluded.email, website = excluded.website,
   website_status = excluded.website_status, notes = excluded.notes, search_tokens = excluded.search_tokens,
   search_text = excluded.search_text, import_batch_id = excluded.import_batch_id, updated_at = excluded.updated_at`);
await bulkInsert('opportunities', Object.keys(opportunityRows[0]), opportunityRows,
  `company_name = excluded.company_name, title = excluded.title, stage_code = excluded.stage_code,
   import_batch_id = excluded.import_batch_id, updated_at = excluded.updated_at`);
await bulkInsert('contacts', Object.keys(contactRows[0]), contactRows,
  `phone = excluded.phone, phone_e164 = excluded.phone_e164, email = excluded.email, updated_at = excluded.updated_at`);
await bulkInsert('import_batches', Object.keys(batches[0]), batches,
  `status = excluded.status, total_rows = excluded.total_rows, created_count = excluded.created_count,
   skipped_count = excluded.skipped_count, updated_at = excluded.updated_at`);
await bulkInsert('import_rows', Object.keys(importRowRows[0]), importRowRows,
  `status = excluded.status, company_id = excluded.company_id, action_taken = excluded.action_taken`);

await client.query('commit');

const totals = await client.query(
  `select
     (select count(*) from crm.companies where workspace_id = $1 and is_deleted = false)::int companies,
     (select count(*) from crm.opportunities where workspace_id = $1 and is_deleted = false)::int opportunities,
     (select count(*) from crm.contacts where workspace_id = $1 and is_deleted = false)::int contacts,
     (select count(*) from crm.regions where workspace_id = $1)::int regions`,
  [WORKSPACE],
);
const byCountry = await client.query(
  `select country_id, count(*)::int n from crm.companies where workspace_id = $1 and is_deleted = false group by 1 order by 1`,
  [WORKSPACE],
);
await client.end();

console.log(JSON.stringify({
  sourceRows: prospects.length,
  perCountry,
  perGovernorate,
  duplicatesInFile: duplicateNames.length,
  duplicateNames: duplicateNames.slice(0, 12),
  db: { byCountry: byCountry.rows, totals: totals.rows[0] },
}, null, 1));
