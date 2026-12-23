/**
 * Import the Saudi hotel-prospects workbook straight into PostgreSQL.
 *
 * The workbook (13 region tabs, one property per row) was built for this CRM, so
 * it lands in the same tables the Egyptian import will use: companies, regions,
 * opportunities, and an import batch that records what happened row by row.
 *
 * Ids are derived from the row (name + city), so re-running this script updates
 * instead of duplicating. Reference ids match the app's own seed (sec_hotels,
 * ctr_sa, sa_gov_*, sa_city_*) so the governorate grouping lines up with the
 * data the app seeds and with the Egyptian set arriving from Firestore.
 *
 * Usage: npx tsx scripts/import-saudi.ts <dir-with-tab-json> <workspace-id>
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';
import { pgConnectionOptions } from '../api/_lib/pgConnectionOptions.js';
import { normalizeArabicText, buildSearchText, buildSearchTokens } from '../src/lib/normalization';
import { normalizePhoneNumber } from '../src/lib/phone';
import { assertSeedIdsResolve, qualifiedSeedId, readSeedState } from './seedIds.js';

const WORKSPACE = process.argv[3];
const DIR = process.argv[2];
if (!WORKSPACE || !DIR) {
  console.error('Usage: npx tsx scripts/import-saudi.ts <dir> <workspace-id>');
  process.exit(1);
}

const dburl = process.env.DATABASE_URL || fs.readFileSync('/home/sandbox/.neon/dburl', 'utf8').trim();
const client = new pg.Client(pgConnectionOptions(dburl));

/** Deterministic uuid so a re-run updates the same rows. */
const NAMESPACE = '8f0c1a52-2f4a-4a1e-9d5f-aqarcodecrm0';
function stableId(key: string): string {
  const h = crypto.createHash('sha1').update(`${NAMESPACE}:${key}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

// Tab -> governorate (ids from the app's own seed).
const TABS: Array<{ file: string; governorateId: string }> = [
  { file: '2.json', governorateId: 'sa_gov_makkah' },
  { file: '3.json', governorateId: 'sa_gov_eastern' },
  { file: '4.json', governorateId: 'sa_gov_madinah' },
  { file: '5.json', governorateId: 'sa_gov_asir' },
  { file: '6.json', governorateId: 'sa_gov_riyadh' },
  { file: '7.json', governorateId: 'sa_gov_qassim' },
  { file: '8.json', governorateId: 'sa_gov_jouf' },
  { file: '9.json', governorateId: 'sa_gov_tabuk' },
  { file: '10.json', governorateId: 'sa_gov_northern' },
  { file: '11.json', governorateId: 'sa_gov_hail' },
  { file: '12.json', governorateId: 'sa_gov_jazan' },
  { file: '13.json', governorateId: 'sa_gov_baha' },
  { file: '14.json', governorateId: 'sa_gov_najran' },
];

const GOVERNORATES: Record<string, { ar: string; en: string }> = {
  sa_gov_makkah: { ar: 'منطقة مكة المكرمة', en: 'Makkah Province' },
  sa_gov_eastern: { ar: 'المنطقة الشرقية', en: 'Eastern Province' },
  sa_gov_madinah: { ar: 'منطقة المدينة المنورة', en: 'Madinah Province' },
  sa_gov_asir: { ar: 'منطقة عسير', en: 'Asir Province' },
  sa_gov_riyadh: { ar: 'منطقة الرياض', en: 'Riyadh Province' },
  sa_gov_qassim: { ar: 'منطقة القصيم', en: 'Qassim Province' },
  sa_gov_jouf: { ar: 'منطقة الجوف', en: 'Al Jouf Province' },
  sa_gov_tabuk: { ar: 'منطقة تبوك', en: 'Tabuk Province' },
  sa_gov_northern: { ar: 'منطقة الحدود الشمالية', en: 'Northern Borders' },
  sa_gov_hail: { ar: 'منطقة حائل', en: 'Hail Province' },
  sa_gov_jazan: { ar: 'منطقة جازان', en: 'Jazan Province' },
  sa_gov_baha: { ar: 'منطقة الباحة', en: 'Al Bahah Province' },
  sa_gov_najran: { ar: 'منطقة نجران', en: 'Najran Province' },
};

// Cities the app's seed already defines.
const SEED_CITIES: Record<string, { id: string; en: string }> = {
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

function mapWebsiteStatus(raw: string, hasWebsite: boolean): string {
  const value = raw.trim();
  if (!value) return hasWebsite ? 'active' : 'none';
  if (value.startsWith('شغال')) return 'active';
  if (value.includes('بطيء') || value.includes('تايم أوت')) return 'unknown';
  if (value.includes('بيرجع خطأ')) return 'outdated';
  if (value.includes('Booking')) return 'ota_only';
  if (value.includes('مفيش موقع')) return 'none';
  if (value.includes('مش بيفتح')) return 'none';
  if (value.includes('فاضية')) return 'none';
  if (value.includes('باركِد')) return 'none';
  return 'unknown';
}

function cell(row: unknown[], index: number): string {
  const value = row[index];
  return value === null || value === undefined ? '' : String(value).trim();
}

interface Parsed {
  governorateId: string;
  cityName: string;
  nameAr: string;
  propertyType: string | null;
  roomCount: number | null;
  phone: string | null;
  address: string | null;
  website: string | null;
  websiteStatus: string;
  notes: string | null;
  source: string;
  raw: Record<string, string>;
}

const rows: Parsed[] = [];
const skippedBands: string[] = [];
for (const tab of TABS) {
  const payload = JSON.parse(fs.readFileSync(path.join(DIR, tab.file), 'utf8'));
  const values: unknown[][] = payload.values ?? [];
  for (const row of values.slice(1)) {
    const name = cell(row, 0);
    const city = cell(row, 1);
    if (!name) continue;
    // City band rows ("جدة — 48 فندق") carry one populated cell.
    if (!city || /—/.test(name)) {
      skippedBands.push(name);
      continue;
    }
    const phoneRaw = cell(row, 6) || cell(row, 5);
    const website = cell(row, 8) || null;
    const rooms = Number(cell(row, 4).replace(/[^\d]/g, ''));
    rows.push({
      governorateId: tab.governorateId,
      cityName: city,
      nameAr: name,
      propertyType: cell(row, 3) || null,
      roomCount: Number.isFinite(rooms) && rooms > 0 ? rooms : null,
      phone: phoneRaw || null,
      address: cell(row, 7) || null,
      website,
      websiteStatus: mapWebsiteStatus(cell(row, 9), Boolean(website)),
      notes: cell(row, 13) || null,
      source: cell(row, 14) || 'Google Maps',
      raw: {
        name, city, region: cell(row, 2), type: cell(row, 3), rooms: cell(row, 4),
        phone: cell(row, 5), mobile: cell(row, 6), address: cell(row, 7),
        website: cell(row, 8), websiteStatus: cell(row, 9), ota: cell(row, 10),
        rating: cell(row, 11), reviews: cell(row, 12), notes: cell(row, 13), source: cell(row, 14),
      },
    });
  }
}

await client.connect();
await client.query('begin');

// Seed ids are workspace-qualified once 0039 has run; the guard below refuses to write bare ones.
const seedState = await readSeedState(client, WORKSPACE);
const P = seedState.prefix;
const COUNTRY_ID = qualifiedSeedId(P, 'ctr_sa');
const SECTOR_ID = qualifiedSeedId(P, 'sec_hotels');
const SOURCE_ID = qualifiedSeedId(P, 'src_google_maps');
const regionId = (baseId: string) => qualifiedSeedId(P, baseId);
assertSeedIdsResolve(seedState, [COUNTRY_ID, SECTOR_ID, SOURCE_ID, ...Object.keys(GOVERNORATES).map(regionId)]);

// --- reference data (idempotent, matches the app's seed) --------------------
await client.query(
  `insert into crm.workspaces (id, owner_id) values ($1, $1) on conflict (id) do nothing`,
  [WORKSPACE],
);
await client.query(
  `insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency, calling_code, timezone)
   values ('${COUNTRY_ID}', $1, 'SA', 'السعودية', 'Saudi Arabia', 'SAR', '+966', 'Asia/Riyadh')
   on conflict (id) do nothing`,
  [WORKSPACE],
);
await client.query(
  `insert into crm.sectors (id, workspace_id, code, name_ar, name_en, sort_order)
   values ('${SECTOR_ID}', $1, 'hotels', 'الفنادق والضيافة', 'Hotels & Hospitality', 1)
   on conflict (id) do nothing`,
  [WORKSPACE],
);
for (const [id, names] of Object.entries(GOVERNORATES)) {
  await client.query(
    `insert into crm.regions (id, workspace_id, country_id, parent_id, level, name_ar, name_en, normalized_name)
     values ($1, $2, '${COUNTRY_ID}', null, 'governorate', $3, $4, $5)
     on conflict (id) do nothing`,
    [regionId(id), WORKSPACE, names.ar, names.en, normalizeArabicText(names.ar)],
  );
}

// --- cities -----------------------------------------------------------------
const cityIdByName = new Map<string, string>();
const newCities: string[] = [];
for (const row of rows) {
  const norm = normalizeArabicText(row.cityName);
  if (cityIdByName.has(norm)) continue;
  const seeded = SEED_CITIES[row.cityName];
  const id = regionId(seeded?.id ?? `sa_city_${crypto.createHash('sha1').update(norm).digest('hex').slice(0, 10)}`);
  if (!seeded) newCities.push(row.cityName);
  cityIdByName.set(norm, id);
  await client.query(
    `insert into crm.regions (id, workspace_id, country_id, parent_id, level, name_ar, name_en, normalized_name)
     values ($1, $2, '${COUNTRY_ID}', $3, 'city', $4, $5, $6)
     on conflict (id) do nothing`,
    [id, WORKSPACE, regionId(row.governorateId), row.cityName, seeded?.en ?? row.cityName, norm],
  );
}

// --- batch record -----------------------------------------------------------
const BATCH_ID = stableId('import:saudi-hotel-prospects:2026-12-16');
await client.query(
  `insert into crm.import_batches (id, workspace_id, source_type, file_name, file_hash, status, total_rows)
   values ($1, $2, 'google_sheets', 'Saudi hotel prospects (13 regions)', $3, 'processing', $4)
   on conflict (id) do update set status = 'processing', total_rows = excluded.total_rows`,
  [BATCH_ID, WORKSPACE, crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex'), rows.length],
);

// --- companies + opportunities ---------------------------------------------
const seen = new Map<string, string>();
const perGovernorate = new Map<string, number>();
let created = 0;
let duplicates = 0;
const duplicateNames: string[] = [];

for (const row of rows) {
  const norm = normalizeArabicText(row.nameAr);
  const dedupeKey = `${norm}|ctr_sa`;
  if (seen.has(dedupeKey)) {
    duplicates += 1;
    duplicateNames.push(`${row.nameAr} (${row.cityName})`);
    await client.query(
      `insert into crm.import_rows (id, workspace_id, batch_id, row_index, status, company_name, action_taken, previous_snapshot)
       values ($1, $2, $3, $4, 'skipped', $5, 'duplicate in file', $6::jsonb)
       on conflict (id) do nothing`,
      [stableId(`row:sa:${dedupeKey}`), WORKSPACE, BATCH_ID, created + duplicates, row.nameAr, JSON.stringify(row.raw)],
    );
    continue;
  }
  seen.set(dedupeKey, row.nameAr);

  const cityId = cityIdByName.get(normalizeArabicText(row.cityName)) ?? null;
  const companyId = stableId(`company:sa:${dedupeKey}|${row.cityName}`);
  const phone = normalizePhoneNumber(row.phone, 'SA');
  const searchTokens = buildSearchTokens([row.nameAr, row.cityName, row.propertyType, row.address]);
  const searchText = buildSearchText([row.nameAr, row.cityName, row.propertyType, row.address, row.phone]);
  const now = new Date().toISOString();

  await client.query(
    `insert into crm.companies (
       id, workspace_id, name_ar, name_en, normalized_name, sector_id, country_id,
       governorate_id, city_id, area_id, region_label, property_type, room_count,
       address, phone, phone_e164, email, website, demo_url, website_status, source_id,
       tag_ids, current_stage_code, last_contact_at, next_action, next_action_due_at,
       notes, search_tokens, search_text, import_batch_id, is_deleted, created_at, updated_at)
     values ($1,$2,$3,null,$4,'${SECTOR_ID}','${COUNTRY_ID}',$5,$6,null,$7,$8,$9,$10,$11,$12,null,$13,null,$14,'${SOURCE_ID}',
       '{}','new',null,null,null,$15,$16,$17,$18,false,$19,$19)
     on conflict (id) do update set
       name_ar = excluded.name_ar, normalized_name = excluded.normalized_name,
       governorate_id = excluded.governorate_id, city_id = excluded.city_id,
       region_label = excluded.region_label, property_type = excluded.property_type,
       room_count = excluded.room_count, address = excluded.address, phone = excluded.phone,
       phone_e164 = excluded.phone_e164, website = excluded.website,
       website_status = excluded.website_status, notes = excluded.notes,
       search_tokens = excluded.search_tokens, search_text = excluded.search_text,
       import_batch_id = excluded.import_batch_id, updated_at = excluded.updated_at`,
    [
      companyId, WORKSPACE, row.nameAr, norm, regionId(row.governorateId), cityId, row.cityName,
      row.propertyType, row.roomCount, row.address, row.phone, phone.e164, row.website,
      row.websiteStatus, row.notes, searchTokens, searchText, BATCH_ID, now,
    ],
  );

  const oppId = stableId(`opportunity:sa:${companyId}`);
  await client.query(
    `insert into crm.opportunities (
       id, workspace_id, company_id, company_name, sector_id, title, stage_code, stage_id,
       estimated_value, currency, probability, lost_reason, deferred_until, next_action,
       next_action_due_at, notes, status, import_batch_id, is_deleted, created_at, updated_at)
     values ($1,$2,$3,$4,'${SECTOR_ID}',$5,'new',null,null,'SAR',10,null,null,null,null,null,'open',$6,false,$7,$7)
     on conflict (id) do update set
       company_name = excluded.company_name, title = excluded.title,
       stage_code = excluded.stage_code, import_batch_id = excluded.import_batch_id,
       updated_at = excluded.updated_at`,
    [oppId, WORKSPACE, companyId, row.nameAr, `${row.nameAr} — Opportunity`.slice(0, 200), BATCH_ID, now],
  );

  await client.query(
    `insert into crm.import_rows (id, workspace_id, batch_id, row_index, status, company_id, company_name, action_taken, previous_snapshot)
     values ($1,$2,$3,$4,'created',$5,$6,'company created with opportunity',$7::jsonb)
     on conflict (id) do update set status = 'created', company_id = excluded.company_id`,
    [stableId(`row:sa:${dedupeKey}`), WORKSPACE, BATCH_ID, created + duplicates, companyId, row.nameAr, JSON.stringify(row.raw)],
  );

  created += 1;
  perGovernorate.set(row.governorateId, (perGovernorate.get(row.governorateId) ?? 0) + 1);
}

await client.query(
  `update crm.import_batches set status = 'completed', total_rows = $2, created_count = $3, skipped_count = $4 where id = $1`,
  [BATCH_ID, rows.length, created, duplicates],
);

await client.query('commit');

const dbCounts = await client.query(
  `select country_id, count(*)::int as n from crm.companies where workspace_id = $1 and is_deleted = false group by 1`,
  [WORKSPACE],
);
const oppCount = await client.query(
  `select count(*)::int as n from crm.opportunities where workspace_id = $1 and is_deleted = false`,
  [WORKSPACE],
);
await client.end();

console.log(JSON.stringify({
  parsedRows: rows.length,
  created,
  duplicatesInFile: duplicates,
  duplicateNames: duplicateNames.slice(0, 10),
  bandRowsSkipped: skippedBands.length,
  perGovernorate: Object.fromEntries([...perGovernorate.entries()]),
  cities: cityIdByName.size,
  newCities,
  db: { companiesByCountry: dbCounts.rows, opportunities: oppCount.rows[0].n },
}, null, 1));
