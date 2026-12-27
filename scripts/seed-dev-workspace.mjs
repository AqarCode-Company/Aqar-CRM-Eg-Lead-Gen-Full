#!/usr/bin/env node
/**
 * Seed a disposable local workspace so the app can be opened and screenshotted without touching a
 * real database. It writes one workspace (the Firebase Auth emulator uid you pass in), the
 * reference lists that workspace needs, a dozen Egyptian property prospects with contacts,
 * opportunities and activities, a few channel feeds with the nights they hold, two competitors, and
 * four ideas across the lifecycle.
 *
 *   DATABASE_URL=postgres://postgres@localhost:55432/aqar_dev?sslmode=disable \
 *     node scripts/seed-dev-workspace.mjs --workspace <firebase-uid> [--email owner@example.test]
 *
 * Every row is scoped to that one workspace and the script deletes that workspace's rows first, so
 * running it twice leaves the same data. It refuses to run against a database whose workspaces
 * table holds a workspace flagged is_demo = false that is not the one being seeded, and it refuses
 * a connection string that looks like a hosted database unless --force is passed.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { pgConnectionOptions } from '../api/_lib/pgConnectionOptions.js';

const here = dirname(fileURLToPath(import.meta.url));

function arg(name, fallback = undefined) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const next = process.argv[index + 1];
  return next && !next.startsWith('--') ? next : true;
}

const workspace = arg('workspace') ?? process.env.SEED_WORKSPACE_ID;
const email = arg('email') ?? process.env.SEED_WORKSPACE_EMAIL ?? 'owner@aqarcode.test';
const force = arg('force') === true;

if (!workspace || typeof workspace !== 'string') {
  console.error('Missing --workspace <firebase-uid>. Nothing was written.');
  process.exit(2);
}

function envFromDotEnv(key) {
  try {
    const text = readFileSync(resolve(here, '..', '.env'), 'utf8');
    const line = text.split('\n').find((l) => l.trim().startsWith(`${key}=`));
    if (!line) return undefined;
    return line.slice(line.indexOf('=') + 1).trim().replace(/^"|"$/g, '');
  } catch {
    return undefined;
  }
}

const connectionString = process.env.DATABASE_URL ?? envFromDotEnv('DATABASE_URL');
if (!connectionString) {
  console.error('DATABASE_URL is not set. Nothing was written.');
  process.exit(2);
}
if (!force && /neon\.tech|supabase\.co|amazonaws\.com|render\.com|railway\.app/.test(connectionString)) {
  console.error(
    'That connection string looks like a hosted database. This script writes demo rows and is for a local Postgres only. Pass --force if you are certain.',
  );
  process.exit(2);
}

const id = (prefix, key) => `${prefix}_${createHash('sha1').update(key).digest('hex').slice(0, 12)}`;
const normalize = (value) => (value ?? '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim().toLowerCase();
const tokens = (value) => normalize(value).split(' ').filter(Boolean);

const SECTORS = [
  ['hotels', 'الفنادق والضيافة', 'Hotels & Hospitality'],
  ['furnished', 'شقق مفروشة', 'Furnished apartments'],
  ['serviced', 'شقق فندقية', 'Serviced apartments'],
  ['developer', 'تطوير عقاري', 'Real estate developer'],
  ['property_mgmt', 'إدارة أملاك', 'Property management'],
  ['broker', 'وساطة عقارية', 'Brokerage'],
];

const STAGES = [
  ['new', 'جديد', 'New', 1, 'open'],
  ['contacted', 'تم التواصل', 'Contacted', 2, 'open'],
  ['qualified', 'مؤهل', 'Qualified', 3, 'open'],
  ['proposal', 'عرض سعر', 'Proposal', 4, 'open'],
  ['won', 'تم البيع', 'Won', 5, 'won'],
  ['lost', 'خسرناه', 'Lost', 6, 'lost'],
];

const SOURCES = [
  ['referral', 'ترشيح من عميل', 'Referral'],
  ['whatsapp', 'واتساب', 'WhatsApp'],
  ['website', 'الموقع', 'Website'],
  ['cold_call', 'اتصال مباشر', 'Cold call'],
];

const TAGS = [
  ['big_budget', 'ميزانية كبيرة', 'Big budget'],
  ['needs_photos', 'محتاج تصوير', 'Needs photography'],
  ['ready_to_start', 'جاهز يبدأ', 'Ready to start'],
];

// name, sector, area/governorate, property type, rooms, stage, phone, website status
const COMPANIES = [
  ['فندق كليوباترا ريزيدنس', 'hotels', 'الغردقة، البحر الأحمر', 'فندق', 64, 'proposal', '+20653334410', 'has'],
  ['شقق مارينا فيو المفروشة', 'furnished', 'العلمين الجديدة، مطروح', 'شقق مفروشة', 18, 'qualified', '+201022334455', 'none'],
  ['شركة دلتا للتطوير العقاري', 'developer', 'المنصورة، الدقهلية', 'مشروع سكني', null, 'contacted', '+20502223311', 'has'],
  ['فندق النيل بلازا', 'hotels', 'القاهرة، القاهرة', 'فندق', 120, 'won', '+20225778899', 'has'],
  ['شاليهات سهل حشيش باي', 'serviced', 'سهل حشيش، البحر الأحمر', 'شاليهات', 40, 'proposal', '+20653556677', 'none'],
  ['شركة النخبة لإدارة الأملاك', 'property_mgmt', 'الإسكندرية، الإسكندرية', 'إدارة أملاك', 210, 'qualified', '+20342998877', 'has'],
  ['أبراج سموحة السكنية', 'developer', 'سموحة، الإسكندرية', 'أبراج سكنية', null, 'new', '+20342221100', 'none'],
  ['فندق أزور بلو الغردقة', 'hotels', 'الغردقة، البحر الأحمر', 'فندق', 88, 'contacted', '+20653445566', 'has'],
  ['منتجع لافيتا باي', 'serviced', 'مرسى علم، البحر الأحمر', 'منتجع', 52, 'proposal', '+20653778811', 'none'],
  ['مكتب عقارات المحلة الكبرى', 'broker', 'المحلة الكبرى، الغربية', 'مكتب وساطة', null, 'new', '+20402223344', 'none'],
  ['شقق سكني مصر الجديدة', 'furnished', 'مصر الجديدة، القاهرة', 'شقق مفروشة', 12, 'contacted', '+20222667788', 'has'],
  ['شركة الرواد للتطوير العقاري', 'developer', 'العاصمة الإدارية، القاهرة', 'مشروع متكامل', null, 'qualified', '+201033445566', 'has'],
];

const OPPORTUNITIES = [
  ['فندق كليوباترا ريزيدنس', 'باقة موقع + إدارة حجوزات', 'proposal', 148000],
  ['فندق النيل بلازا', 'موقع + داشبورد إدارة', 'won', 96000],
  ['شقق مارينا فيو المفروشة', 'موقع تعريفي + معرض صور', 'qualified', 42500],
  ['شاليهات سهل حشيش باي', 'نظام حجز مباشر', 'proposal', 110000],
  ['شركة النخبة لإدارة الأملاك', 'لوحة إدارة أملاك', 'qualified', 180000],
  ['منتجع لافيتا باي', 'موقع + حملات إعلانية', 'proposal', 130000],
  ['شركة الرواد للتطوير العقاري', 'موقع مشروع + هوية بصرية', 'qualified', 250000],
  ['فندق أزور بلو الغردقة', 'إدارة سوشيال ميديا', 'contacted', 36000],
];

// name in Arabic, name in English, competitor type, city. The audit opens a competitor detail
// screen, so the rig needs at least one competitor to open.
const COMPETITORS = [
  ['وكالة منافسة للتسويق العقاري', 'Rival Realty Marketing', 'agency', 'القاهرة'],
  ['منصة إدارة أملاك منافسة', 'Rival Property Suite', 'saas_local', 'الإسكندرية'],
];

// channel, the company the listing belongs to, the listing name at the channel, direction, url,
// last status, last error, hours since the last sync
const FEEDS = [
  ['booking', 'فندق كليوباترا ريزيدنس', 'كليوباترا ريزيدنس — غرف مزدوجة', 'in', 'https://ical.booking.com/v1/export?t=8f2b1c', 'ok', null, 2],
  ['airbnb', 'شقق مارينا فيو المفروشة', 'مارينا فيو — شقة ٣ غرف', 'in', 'https://www.airbnb.com/calendar/ical/7421139.ics?s=9d0e', 'ok', null, 5],
  ['booking', 'فندق النيل بلازا', 'نيل بلازا — أجنحة النيل', 'in', 'https://ical.booking.com/v1/export?t=aa41d9', 'failed', 'HTTP_404', 26],
  ['expedia', 'شاليهات سهل حشيش باي', 'سهل حشيش باي — شاليهات', 'in', 'https://ical.expedia.com/export/99112.ics', 'new', null, null],
  ['booking', 'فندق كليوباترا ريزيدنس', 'كليوباترا ريزيدنس — الفيد الكامل', 'out', null, 'ok', null, 2],
];

const client = new pg.Client(pgConnectionOptions(connectionString));

await client.connect();
await client.query('begin');

try {
  const others = await client.query(
    'select id, is_demo from crm.workspaces where id <> $1 and coalesce(is_demo, false) = false',
    [workspace],
  );
  if (others.rowCount > 0 && !force) {
    throw new Error(
      `This database holds ${others.rowCount} other real workspace(s). It does not look like a throwaway database; pass --force if you are sure.`,
    );
  }

  // Start from an empty workspace so the script can be run again and again.
  for (const table of [
    // A study names a market and a place, so it goes before them.
    'research_projects',
    'ideas',
    'channel_feed_nights',
    'channel_feeds',
    'activities',
    'opportunities',
    'contacts',
    'companies',
    'tags',
    'sources',
    'pipeline_stages',
    'sectors',
    'countries',
  ]) {
    await client.query(`delete from crm.${table} where workspace_id = $1`, [workspace]);
  }
  await client.query('delete from crm.workspaces where id = $1', [workspace]);

  await client.query(
    `insert into crm.users (id, email, display_name, last_seen_at) values ($1, $2, $3, now())
     on conflict (id) do update set email = excluded.email, display_name = excluded.display_name`,
    [workspace, email, 'مالك مساحة العمل'],
  );
  await client.query(
    `insert into crm.workspaces (id, owner_id, owner_email, owner_name, locale, timezone, is_demo)
     values ($1, $1, $2, $3, 'ar', 'Africa/Cairo', false)`,
    [workspace, email, 'مالك مساحة العمل'],
  );

  const countryId = id('ctr', `${workspace}:EG`);
  await client.query(
    `insert into crm.countries (id, workspace_id, code, name_ar, name_en, currency, calling_code, timezone)
     values ($1, $2, 'EG', 'مصر', 'Egypt', 'EGP', '+20', 'Africa/Cairo')`,
    [countryId, workspace],
  );

  const sectorId = new Map();
  let order = 0;
  for (const [code, ar, en] of SECTORS) {
    const rowId = id('sec', `${workspace}:${code}`);
    sectorId.set(code, rowId);
    await client.query(
      `insert into crm.sectors (id, workspace_id, code, name_ar, name_en, sort_order) values ($1, $2, $3, $4, $5, $6)`,
      [rowId, workspace, code, ar, en, ++order],
    );
  }

  for (const [code, ar, en, position, outcome] of STAGES) {
    await client.query(
      `insert into crm.pipeline_stages (id, workspace_id, sector_id, code, name_ar, name_en, position, outcome_type)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id('stg', `${workspace}:${code}`), workspace, sectorId.get('hotels'), code, ar, en, position, outcome],
    );
  }

  for (const [code, ar, en] of SOURCES) {
    await client.query(
      `insert into crm.sources (id, workspace_id, code, name_ar, name_en) values ($1, $2, $3, $4, $5)`,
      [id('src', `${workspace}:${code}`), workspace, code, ar, en],
    );
  }

  const tagId = new Map();
  for (const [code, ar, en] of TAGS) {
    const rowId = id('tag', `${workspace}:${code}`);
    tagId.set(code, rowId);
    await client.query(
      `insert into crm.tags (id, workspace_id, name_ar, name_en, normalized_name) values ($1, $2, $3, $4, $5)`,
      [rowId, workspace, ar, en, normalize(ar)],
    );
  }

  const companyId = new Map();
  let companyIndex = 0;
  for (const [nameAr, sector, region, propertyType, rooms, stage, phone, websiteStatus] of COMPANIES) {
    const rowId = id('cmp', `${workspace}:${nameAr}`);
    companyId.set(nameAr, rowId);
    // Two things this line used to get wrong, both of which reached the screen: `has` is not
    // a website status the app knows (it rendered as a raw key), and slugging an Arabic name
    // to [a-z0-9] leaves nothing, so every seeded site was "https://-.example".
    const hasWebsite = websiteStatus === 'has';
    const status = hasWebsite ? 'active' : 'none';
    companyIndex += 1;
    const website = hasWebsite ? `https://company-${companyIndex}.example` : null;
    await client.query(
      `insert into crm.companies (
         id, workspace_id, name_ar, name_en, normalized_name, sector_id, country_id, region_label,
         property_type, room_count, phone, email, website, website_status, tag_ids,
         current_stage_code, last_contact_at, next_action, next_action_due_at, search_tokens, search_text
       ) values (
         $1, $2, $3, null, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
         now() - ($16 || ' days')::interval, $17, now() + ($18 || ' days')::interval, $19, $20
       )`,
      [
        rowId,
        workspace,
        nameAr,
        normalize(nameAr),
        sectorId.get(sector),
        countryId,
        region,
        propertyType,
        rooms,
        phone,
        `info${companyIndex}@example.test`,
        website,
        status,
        [tagId.get(companyIndex % 2 === 0 ? 'big_budget' : 'ready_to_start')],
        stage,
        String(companyIndex + 1),
        companyIndex % 3 === 0 ? 'متابعة عرض السعر' : 'اتصال تاني للتأكيد',
        String((companyIndex % 5) + 1),
        tokens(nameAr),
        normalize(nameAr),
      ],
    );
  }

  let contactIndex = 0;
  for (const [nameAr] of COMPANIES) {
    contactIndex += 1;
    const names = ['محمود عبد الرحمن', 'سارة الشريف', 'كريم فتحي', 'هبة منصور', 'أحمد صلاح', 'نورهان عادل'];
    const titles = ['مدير الفندق', 'مسؤول الحجوزات', 'مدير التسويق', 'مالك', 'مدير المبيعات', 'مسؤول تشغيل'];
    await client.query(
      `insert into crm.contacts (id, workspace_id, company_id, full_name, job_title, phone, email, has_whatsapp, preferred_language, is_primary)
       values ($1, $2, $3, $4, $5, $6, $7, true, 'ar', true)`,
      [
        id('cnt', `${workspace}:${nameAr}:1`),
        workspace,
        companyId.get(nameAr),
        names[contactIndex % names.length],
        titles[contactIndex % titles.length],
        `+2010${String(10000000 + contactIndex * 137).slice(0, 8)}`,
        `contact${contactIndex}@example.test`,
      ],
    );
  }

  let oppIndex = 0;
  for (const [nameAr, title, stage, value] of OPPORTUNITIES) {
    oppIndex += 1;
    await client.query(
      `insert into crm.opportunities (
         id, workspace_id, company_id, company_name, sector_id, title, stage_code, estimated_value,
         currency, probability, next_action, next_action_due_at, status
       ) values ($1, $2, $3, $4, $5, $6, $7, $8, 'EGP', $9, $10, now() + ($11 || ' days')::interval, $12)`,
      [
        id('opp', `${workspace}:${nameAr}`),
        workspace,
        companyId.get(nameAr),
        nameAr,
        sectorId.get(COMPANIES.find((row) => row[0] === nameAr)?.[1] ?? 'hotels'),
        title,
        stage,
        value,
        stage === 'won' ? 100 : stage === 'proposal' ? 60 : 30,
        'إرسال العرض المحدّث',
        String((oppIndex % 4) + 1),
        stage === 'won' ? 'won' : 'open',
      ],
    );
  }

  const activityTypes = ['call', 'whatsapp', 'meeting', 'note', 'task'];
  const summaries = [
    'اتصال أول: عايز موقع جديد قبل الموسم',
    'بعتنا العرض على واتساب ورد إنه هيراجعه',
    'اجتماع في الفندق: اتكلمنا عن الحجوزات المباشرة',
    'ملاحظة: عنده مشكلة إن الحجوزات بتيجي من Booking بس',
    'مهمة: تجهيز عرض السعر النهائي',
  ];
  let actIndex = 0;
  for (const [nameAr] of COMPANIES) {
    for (let i = 0; i < 2; i += 1) {
      const type = activityTypes[actIndex % activityTypes.length];
      await client.query(
        `insert into crm.activities (
           id, workspace_id, company_id, company_name, type, summary, outcome, next_step,
           occurred_at, is_completed
         ) values ($1, $2, $3, $4, $5, $6, $7, $8, now() - ($9 || ' days')::interval, $10)`,
        [
          id('act', `${workspace}:${nameAr}:${i}`),
          workspace,
          companyId.get(nameAr),
          nameAr,
          type,
          summaries[actIndex % summaries.length],
          i === 0 ? 'تم' : null,
          i === 0 ? 'متابعة الأسبوع الجاي' : 'مستني رد',
          String(actIndex + 1),
          i === 0,
        ],
      );
      actIndex += 1;
    }
  }

  const hasChannelTables = await client.query(
    "select to_regclass('crm.channel_feeds') as feeds, to_regclass('crm.channel_feed_nights') as nights",
  );
  const channelTables = Boolean(hasChannelTables.rows[0]?.feeds && hasChannelTables.rows[0]?.nights);
  if (!channelTables) {
    console.log('crm.channel_feeds is not in this database yet (migration 0020); skipping the channel feeds.');
  }

  let feedIndex = 0;
  for (const [channel, companyName, listingName, direction, icsUrl, status, error, syncedHoursAgo] of channelTables ? FEEDS : []) {
    feedIndex += 1;
    const feedId = id('feed', `${workspace}:${channel}:${listingName}:${direction}`);
    const outToken = direction === 'out' ? createHash('sha256').update(`${workspace}:${feedId}`).digest('hex').slice(0, 32) : null;
    await client.query(
      `insert into crm.channel_feeds (
         id, workspace_id, company_id, channel, listing_name, direction, ics_url, out_token,
         last_synced_at, last_status, last_error
       ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        feedId,
        workspace,
        companyId.get(companyName) ?? null,
        channel,
        listingName,
        direction,
        icsUrl,
        outToken,
        syncedHoursAgo === null ? null : new Date(Date.now() - syncedHoursAgo * 3600 * 1000),
        status,
        error,
      ],
    );

    if (direction === 'in' && status === 'ok') {
      // A believable occupancy: a few stays over the coming month, each holding consecutive nights.
      const starts = [1, 4, 11, 18, 24];
      for (const [offset, start] of starts.entries()) {
        const length = 2 + ((feedIndex + offset) % 4);
        for (let night = 0; night < length; night += 1) {
          const day = new Date();
          day.setUTCHours(0, 0, 0, 0);
          day.setUTCDate(day.getUTCDate() + start + night);
          await client.query(
            `insert into crm.channel_feed_nights (feed_id, workspace_id, night, source, external_uid)
             values ($1, $2, $3, 'feed', $4) on conflict do nothing`,
            [feedId, workspace, day.toISOString().slice(0, 10), `stay-${feedIndex}-${offset}`],
          );
        }
      }
    }
  }

  // One competitor, so the competitor detail screen has a record to open. The audit walks
  // /competitors/:competitorId and the rig had no competitor at all, which left that screen
  // unaudited while the run reported a clean directory. Two more rows give the directory and the
  // detail view something to compare against, which is what the screen is for.
  let competitorIndex = 0;
  for (const [nameAr, nameEn, type, city] of COMPETITORS) {
    competitorIndex += 1;
    await client.query(
      `insert into crm.competitors (
         id, workspace_id, name_ar, name_en, display_name, normalized_name, competitor_type,
         classification, status, city, country_code, website, notes, search_text, search_tokens
       ) values ($1, $2, $3, $4, $4, $5, $6, 'direct', 'active', $7, 'EG', $8, $9, $10, $11)`,
      [
        id('cpt', `${workspace}:competitor:${nameEn}`),
        workspace,
        nameAr,
        nameEn,
        normalize(nameAr),
        type,
        city,
        `https://competitor-${competitorIndex}.example`,
        'منافس تجريبي أنشأه الريج لفحص شاشة المنافسين',
        normalize(`${nameAr} ${nameEn}`),
        tokens(`${nameAr} ${nameEn}`),
      ],
    );
  }

  // Four ideas across the lifecycle, so the ideas screen has something to read and something to
  // move. The venture-studio browser journey creates its own and submits it; these are the rows it
  // reads first. Guarded like the channel feeds: the table arrives with migration 0034.
  const hasIdeasTable = await client.query("select to_regclass('crm.ideas') as ideas");
  if (hasIdeasTable.rows[0]?.ideas) {
    const IDEAS = [
      ['متابعة أسعار المنافسين أسبوعيًا', 'قائمة أسعار المنافسين تتغير ولا نراها إلا بعد فوات الأوان.', 'customer_feedback', 70, 'validated'],
      ['تنبيه تلقائي عند نزول سعر منافس', 'لوحة الأسعار لا ترسل تنبيهًا حين يتغير سعر منافس.', 'research_finding', 45, 'under_review'],
      ['تقرير أسبوعي جاهز للإدارة', 'الإدارة تطلب ملخصًا كل أسبوع ويُجمع يدويًا من عدة شاشات.', 'user', 60, 'submitted'],
      ['حفظ بحث المنافسين في ملف واحد', 'ملاحظات البحث مبعثرة بين ملفات ولا يعرف أحد أيها الأحدث.', 'other', 20, 'draft'],
    ];
    let ideaIndex = 0;
    for (const [title, summary, origin, priority, status] of IDEAS) {
      ideaIndex += 1;
      await client.query(
        `insert into crm.ideas (
           id, workspace_id, title, summary, origin, priority, status, created_at, updated_at
         ) values ($1, $2, $3, $4, $5, $6, $7, now() - ($8 || ' days')::interval, now() - ($8 || ' days')::interval)`,
        [id('idea', `${workspace}:${title}`), workspace, title, summary, origin, priority, status, String(ideaIndex)],
      );
    }
    console.log(`Seeded ${IDEAS.length} ideas.`);
  } else {
    console.log('crm.ideas is not in this database yet (migration 0034); skipping the ideas.');
  }

  await client.query('commit');

  const counts = await client.query(
    `select
       (select count(*) from crm.companies where workspace_id = $1) companies,
       (select count(*) from crm.contacts where workspace_id = $1) contacts,
       (select count(*) from crm.opportunities where workspace_id = $1) opportunities,
       (select count(*) from crm.activities where workspace_id = $1) activities,
       (select count(*) from crm.channel_feeds where workspace_id = $1) feeds,
       (select count(*) from crm.channel_feed_nights where workspace_id = $1) nights,
       (select count(*) from crm.competitors where workspace_id = $1) competitors`,
    [workspace],
  );
  console.log('Seeded workspace', workspace, JSON.stringify(counts.rows[0]));
} catch (error) {
  await client.query('rollback').catch(() => undefined);
  console.error('Seed failed and was rolled back:', error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
