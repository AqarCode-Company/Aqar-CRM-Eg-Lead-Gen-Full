/**
 * Import the Egyptian hotel-prospects workbook straight into PostgreSQL.
 *
 * Same shape as scripts/import-saudi.ts: one company per property, one
 * opportunity per company in the initial stage, areas as regions under their
 * governorate, and an import batch that records every row.
 *
 * Ids are derived from the row (name + area), so re-running updates instead of
 * duplicating. A deal keeps the stage it has reached. Governorate ids match the app's own seed (eg_gov_*).
 *
 * Usage: npx tsx scripts/import-egypt.ts <dir-with-tab-json> <workspace-id>
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';
import { pgConnectionOptions } from '../api/_lib/pgConnectionOptions.js';
import { buildSearchText, buildSearchTokens, normalizeArabicText, normalizePhoneNumber } from '@aqar/shared-utils';
import { assertSeedIdsResolve, qualifiedSeedId, readSeedState } from './seedIds.js';

const WORKSPACE = process.argv[3];
const DIR = process.argv[2];
if (!WORKSPACE || !DIR) {
  console.error('Usage: npx tsx scripts/import-egypt.ts <dir> <workspace-id>');
  process.exit(1);
}

const dburl = process.env.DATABASE_URL || fs.readFileSync('/home/sandbox/.neon/dburl', 'utf8').trim();
const client = new pg.Client(pgConnectionOptions(dburl));

const NAMESPACE = '8f0c1a52-2f4a-4a1e-9d5f-aqarcodecrm0';
function stableId(key: string): string {
  const h = crypto.createHash('sha1').update(`${NAMESPACE}:${key}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

// Sheet tab order as read into /tmp/eg/N.json (1 is the map tab).
const TABS: Array<{ file: string; governorateId: string; ar: string; en: string }> = [
  { file: '2.json', governorateId: 'eg_gov_cairo', ar: 'القاهرة', en: 'Cairo' },
  { file: '3.json', governorateId: 'eg_gov_giza', ar: 'الجيزة', en: 'Giza' },
  { file: '4.json', governorateId: 'eg_gov_alexandria', ar: 'الإسكندرية', en: 'Alexandria' },
  { file: '5.json', governorateId: 'eg_gov_red_sea', ar: 'البحر الأحمر', en: 'Red Sea' },
  { file: '6.json', governorateId: 'eg_gov_south_sinai', ar: 'جنوب سيناء', en: 'South Sinai' },
  { file: '7.json', governorateId: 'eg_gov_north_sinai', ar: 'شمال سيناء', en: 'North Sinai' },
  { file: '8.json', governorateId: 'eg_gov_luxor', ar: 'الأقصر', en: 'Luxor' },
  { file: '9.json', governorateId: 'eg_gov_aswan', ar: 'أسوان', en: 'Aswan' },
  { file: '10.json', governorateId: 'eg_gov_matrouh', ar: 'مطروح', en: 'Matrouh' },
  { file: '11.json', governorateId: 'eg_gov_qalyubia', ar: 'القليوبية', en: 'Qalyubia' },
  { file: '12.json', governorateId: 'eg_gov_sharqia', ar: 'الشرقية', en: 'Sharqia' },
  { file: '13.json', governorateId: 'eg_gov_dakahlia', ar: 'الدقهلية', en: 'Dakahlia' },
  { file: '14.json', governorateId: 'eg_gov_beheira', ar: 'البحيرة', en: 'Beheira' },
  { file: '15.json', governorateId: 'eg_gov_gharbia', ar: 'الغربية', en: 'Gharbia' },
  { file: '16.json', governorateId: 'eg_gov_menoufia', ar: 'المنوفية', en: 'Menoufia' },
  { file: '17.json', governorateId: 'eg_gov_kafr_el_sheikh', ar: 'كفر الشيخ', en: 'Kafr El Sheikh' },
  { file: '18.json', governorateId: 'eg_gov_damietta', ar: 'دمياط', en: 'Damietta' },
  { file: '19.json', governorateId: 'eg_gov_port_said', ar: 'بورسعيد', en: 'Port Said' },
  { file: '20.json', governorateId: 'eg_gov_ismailia', ar: 'الإسماعيلية', en: 'Ismailia' },
  { file: '21.json', governorateId: 'eg_gov_suez', ar: 'السويس', en: 'Suez' },
  { file: '22.json', governorateId: 'eg_gov_fayoum', ar: 'الفيوم', en: 'Fayoum' },
  { file: '23.json', governorateId: 'eg_gov_beni_suef', ar: 'بني سويف', en: 'Beni Suef' },
  { file: '24.json', governorateId: 'eg_gov_minya', ar: 'المنيا', en: 'Minya' },
  { file: '25.json', governorateId: 'eg_gov_assiut', ar: 'أسيوط', en: 'Assiut' },
  { file: '26.json', governorateId: 'eg_gov_sohag', ar: 'سوهاج', en: 'Sohag' },
  { file: '27.json', governorateId: 'eg_gov_qena', ar: 'قنا', en: 'Qena' },
  { file: '28.json', governorateId: 'eg_gov_new_valley', ar: 'الوادي الجديد', en: 'New Valley' },
];

function mapWebsiteStatus(raw: string): string {
  const value = raw.trim();
  if (!value) return 'unknown';
  if (value.includes('OTA') || value.includes('بورتال')) return 'ota_only';
  if (value.includes('شغال')) return 'active';
  if (value.includes('قديم') || value.includes('واقع')) return 'outdated';
  if (value.includes('من غير موقع') || value.includes('دومين فاضي')) return 'none';
  if (value.includes('مش بيفتح') || value.includes('مقفول')) return 'none';
  return 'unknown';
}

function cell(row: unknown[], index: number): string {
  const value = row[index];
  return value === null || value === undefined ? '' : String(value).trim();
}

interface Parsed {
  governorateId: string;
  governorateAr: string;
  areaName: string;
  nameAr: string;
  propertyType: string | null;
  roomCount: number | null;
  phone: string | null;
  mobile: string | null;
  address: string | null;
  websiteStatus: string;
  email: string | null;
  rating: string;
  reviews: string;
  notes: string | null;
  raw: Record<string, string>;
}

const rows: Parsed[] = [];
for (const tab of TABS) {
  const payload = JSON.parse(fs.readFileSync(path.join(DIR, tab.file), 'utf8'));
  const values: unknown[][] = payload.values ?? [];
  for (const row of values.slice(1)) {
    const name = cell(row, 0);
    if (!name) continue;
    const rooms = Number(cell(row, 3).replace(/[^\d]/g, ''));
    rows.push({
      governorateId: tab.governorateId,
      governorateAr: tab.ar,
      areaName: cell(row, 1) || tab.ar,
      nameAr: name,
      propertyType: cell(row, 2) || null,
      roomCount: Number.isFinite(rooms) && rooms > 0 ? rooms : null,
      phone: cell(row, 4) || null,
      mobile: cell(row, 5) || null,
      address: cell(row, 6) || null,
      websiteStatus: mapWebsiteStatus(cell(row, 7)),
      email: cell(row, 12) || null,
      rating: cell(row, 9),
      reviews: cell(row, 10),
      notes: cell(row, 11) || null,
      raw: {
        name, area: cell(row, 1), type: cell(row, 2), rooms: cell(row, 3),
        phone: cell(row, 4), mobile: cell(row, 5), address: cell(row, 6),
        websiteStatus: cell(row, 7), ota: cell(row, 8), rating: cell(row, 9),
        reviews: cell(row, 10), notes: cell(row, 11), email: cell(row, 12), source: cell(row, 13),
      },
    });
  }
}

await client.connect();
await client.query('begin');

// Seed ids are workspace-qualified once 0039 has run; the guard below refuses to write bare ones.
const seedState = await readSeedState(client, WORKSPACE);
const P = seedState.prefix;
const COUNTRY_ID = qualifiedSeedId(P, 'ctr_eg');
const SECTOR_ID = qualifiedSeedId(P, 'sec_hotels');
const SOURCE_ID = qualifiedSeedId(P, 'src_google_maps');
const regionId = (baseId: string) => qualifiedSeedId(P, baseId);
assertSeedIdsResolve(seedState, [
  COUNTRY_ID,
  SECTOR_ID,
  SOURCE_ID,
  ...TABS.map((tab) => regionId(tab.governorateId)),
]);

await client.query(
  `insert into crm.workspaces (id, owner_id) values ($1, $1) on conflict (id) do nothing`,
  [WORKSPACE],
);
await client.query(
  `insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency, calling_code, timezone)
   values ('${COUNTRY_ID}', $1, 'EG', 'مصر', 'Egypt', 'EGP', '+20', 'Africa/Cairo')
   on conflict (id) do nothing`,
  [WORKSPACE],
);
await client.query(
  `insert into crm.sectors (id, workspace_id, code, name_ar, name_en, sort_order)
   values ('${SECTOR_ID}', $1, 'hotels', 'الفنادق والضيافة', 'Hotels & Hospitality', 1)
   on conflict (id) do nothing`,
  [WORKSPACE],
);
for (const tab of TABS) {
  await client.query(
    `insert into crm.regions (id, workspace_id, country_id, parent_id, level, name_ar, name_en, normalized_name)
     values ($1, $2, '${COUNTRY_ID}', null, 'governorate', $3, $4, $5)
     on conflict (id) do nothing`,
    [regionId(tab.governorateId), WORKSPACE, tab.ar, tab.en, normalizeArabicText(tab.ar)],
  );
}

// Areas: the sheet's المنطقة column, as regions under their governorate.
const areaIdByKey = new Map<string, string>();
const newAreas: string[] = [];
for (const row of rows) {
  const key = `${row.governorateId}|${normalizeArabicText(row.areaName)}`;
  if (areaIdByKey.has(key)) continue;
  const id = regionId(`eg_area_${crypto.createHash('sha1').update(key).digest('hex').slice(0, 10)}`);
  areaIdByKey.set(key, id);
  newAreas.push(`${row.areaName} (${row.governorateAr})`);
  await client.query(
    `insert into crm.regions (id, workspace_id, country_id, parent_id, level, name_ar, name_en, normalized_name)
     values ($1, $2, '${COUNTRY_ID}', $3, 'area', $4, $5, $6)
     on conflict (id) do nothing`,
    [id, WORKSPACE, regionId(row.governorateId), row.areaName, row.areaName, normalizeArabicText(row.areaName)],
  );
}

const BATCH_ID = stableId('import:egypt-hotel-prospects:2026-12-16');
await client.query(
  `insert into crm.import_batches (id, workspace_id, source_type, file_name, file_hash, status, total_rows)
   values ($1, $2, 'google_sheets', 'Egypt hotel prospects (27 governorates)', $3, 'processing', $4)
   on conflict (id) do update set status = 'processing', total_rows = excluded.total_rows`,
  [BATCH_ID, WORKSPACE, crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex'), rows.length],
);

const seen = new Map<string, string>();
const perGovernorate = new Map<string, number>();
let created = 0;
let duplicates = 0;
const duplicateNames: string[] = [];
let contacts = 0;

for (const row of rows) {
  const norm = normalizeArabicText(row.nameAr);
  // The same name in another governorate is another property. The first one read keeps the key every
  // earlier import used, so its ids do not change; a later one adds its governorate.
  const nameKey = `${norm}|ctr_eg`;
  const firstGovernorate = seen.get(nameKey);
  const dedupeKey =
    firstGovernorate && firstGovernorate !== row.governorateId ? `${nameKey}|${row.governorateId}` : nameKey;
  if (seen.has(dedupeKey)) {
    duplicates += 1;
    duplicateNames.push(`${row.nameAr} (${row.areaName})`);
    await client.query(
      `insert into crm.import_rows (id, workspace_id, batch_id, row_index, status, company_name, action_taken, previous_snapshot)
       values ($1, $2, $3, $4, 'skipped', $5, 'duplicate in file', $6::jsonb)
       on conflict (id) do nothing`,
      [stableId(`row:eg:${dedupeKey}`), WORKSPACE, BATCH_ID, created + duplicates, row.nameAr, JSON.stringify(row.raw)],
    );
    continue;
  }
  seen.set(dedupeKey, row.governorateId);

  const areaId = areaIdByKey.get(`${row.governorateId}|${normalizeArabicText(row.areaName)}`) ?? null;
  const companyId = stableId(`company:eg:${dedupeKey}|${row.areaName}`);
  const phoneSource = row.mobile || row.phone;
  const phone = normalizePhoneNumber(phoneSource, 'EG');
  const searchTokens = buildSearchTokens([row.nameAr, row.areaName, row.propertyType, row.address, row.email]);
  const searchText = buildSearchText([row.nameAr, row.areaName, row.propertyType, row.address, row.email, phoneSource]);
  const now = new Date().toISOString();
  const notes = [
    row.notes,
    row.rating ? `تقييم Google: ${row.rating}${row.reviews ? ` (${row.reviews} مراجعة)` : ''}` : null,
  ].filter(Boolean).join(' · ') || null;

  await client.query(
    `insert into crm.companies (
       id, workspace_id, name_ar, name_en, normalized_name, sector_id, country_id,
       governorate_id, city_id, area_id, region_label, property_type, room_count,
       address, phone, phone_e164, email, website, demo_url, website_status, source_id,
       tag_ids, current_stage_code, last_contact_at, next_action, next_action_due_at,
       notes, search_tokens, search_text, import_batch_id, is_deleted, created_at, updated_at)
     values ($1,$2,$3,null,$4,'${SECTOR_ID}','${COUNTRY_ID}',$5,null,$6,$7,$8,$9,$10,$11,$12,$13,null,null,$14,'${SOURCE_ID}',
       '{}','new',null,null,null,$15,$16,$17,$18,false,$19,$19)
     on conflict (id) do update set
       name_ar = excluded.name_ar, normalized_name = excluded.normalized_name,
       governorate_id = excluded.governorate_id, area_id = excluded.area_id,
       region_label = excluded.region_label, property_type = excluded.property_type,
       room_count = excluded.room_count, address = excluded.address, phone = excluded.phone,
       phone_e164 = excluded.phone_e164, email = excluded.email,
       website_status = excluded.website_status, notes = excluded.notes,
       search_tokens = excluded.search_tokens, search_text = excluded.search_text,
       import_batch_id = excluded.import_batch_id, updated_at = excluded.updated_at`,
    [
      companyId, WORKSPACE, row.nameAr, norm, regionId(row.governorateId), areaId, row.areaName,
      row.propertyType, row.roomCount, row.address, phoneSource, phone.e164, row.email,
      row.websiteStatus, notes, searchTokens, searchText, BATCH_ID, now,
    ],
  );

  // The sheet names no contact people; where it gives a mobile or a landline the
  // property's own number becomes the primary contact, labelled as such.
  if (phoneSource) {
    const contactId = stableId(`contact:eg:${companyId}`);
    await client.query(
      `insert into crm.contacts (id, workspace_id, company_id, full_name, job_title, phone, phone_e164, email,
         has_whatsapp, preferred_language, is_primary, notes, is_deleted, created_at, updated_at)
       values ($1,$2,$3,$4,null,$5,$6,$7,$8,'ar',true,$9,false,$10,$10)
       on conflict (id) do update set phone = excluded.phone, phone_e164 = excluded.phone_e164,
         email = excluded.email, updated_at = excluded.updated_at`,
      [
        contactId, WORKSPACE, companyId, row.nameAr.slice(0, 160), phoneSource, phone.e164, row.email,
        Boolean(row.mobile), 'رقم المنشأة من ملف الاستيراد (لا يوجد اسم شخص في الملف)', now,
      ],
    );
    contacts += 1;
  }

  const oppId = stableId(`opportunity:eg:${companyId}`);
  await client.query(
    `insert into crm.opportunities (
       id, workspace_id, company_id, company_name, sector_id, title, stage_code, stage_id,
       estimated_value, currency, probability, lost_reason, deferred_until, next_action,
       next_action_due_at, notes, status, import_batch_id, is_deleted, created_at, updated_at)
     values ($1,$2,$3,$4,'${SECTOR_ID}',$5,'new',null,null,'EGP',10,null,null,null,null,null,'open',$6,false,$7,$7)
     on conflict (id) do update set
       company_name = excluded.company_name, title = excluded.title,
       import_batch_id = excluded.import_batch_id,
       updated_at = excluded.updated_at`,
    [oppId, WORKSPACE, companyId, row.nameAr, `${row.nameAr} — Opportunity`.slice(0, 200), BATCH_ID, now],
  );

  await client.query(
    `insert into crm.import_rows (id, workspace_id, batch_id, row_index, status, company_id, company_name, action_taken, previous_snapshot)
     values ($1,$2,$3,$4,'created',$5,$6,'company created with opportunity',$7::jsonb)
     on conflict (id) do update set status = 'created', company_id = excluded.company_id`,
    [stableId(`row:eg:${dedupeKey}`), WORKSPACE, BATCH_ID, created + duplicates, companyId, row.nameAr, JSON.stringify(row.raw)],
  );

  created += 1;
  perGovernorate.set(row.governorateAr, (perGovernorate.get(row.governorateAr) ?? 0) + 1);
}

await client.query(
  `update crm.import_batches set status = 'completed', total_rows = $2, created_count = $3, skipped_count = $4 where id = $1`,
  [BATCH_ID, rows.length, created, duplicates],
);
await client.query('commit');

const dbCounts = await client.query(
  `select country_id, count(*)::int as n from crm.companies where workspace_id = $1 and is_deleted = false group by 1 order by 1`,
  [WORKSPACE],
);
const totals = await client.query(
  `select
     (select count(*) from crm.companies where workspace_id = $1 and is_deleted = false)::int companies,
     (select count(*) from crm.opportunities where workspace_id = $1 and is_deleted = false)::int opportunities,
     (select count(*) from crm.contacts where workspace_id = $1 and is_deleted = false)::int contacts,
     (select count(*) from crm.regions where workspace_id = $1)::int regions`,
  [WORKSPACE],
);
await client.end();

console.log(JSON.stringify({
  parsedRows: rows.length,
  created,
  duplicatesInFile: duplicates,
  duplicateNames: duplicateNames.slice(0, 12),
  perGovernorate: Object.fromEntries([...perGovernorate.entries()]),
  areas: areaIdByKey.size,
  contactsCreated: contacts,
  db: { byCountry: dbCounts.rows, totals: totals.rows[0] },
}, null, 1));
