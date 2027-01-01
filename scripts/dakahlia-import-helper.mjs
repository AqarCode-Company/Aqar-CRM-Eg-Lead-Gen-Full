#!/usr/bin/env node
/**
 * Dakahlia import helper — makes coverage → lead entry faster.
 *
 * Usage (from repo root):
 *   pnpm tsx scripts/dakahlia-import-helper.mjs summary
 *   pnpm tsx scripts/dakahlia-import-helper.mjs open --sector الإقامة
 *   pnpm tsx scripts/dakahlia-import-helper.mjs template --unit "مركز المنصورة" --type فندق
 *   pnpm tsx scripts/dakahlia-import-helper.mjs queries --unit "مدينة جمصة" --type ريزورت
 *   pnpm tsx scripts/dakahlia-import-helper.mjs checklist --sector السفر
 *
 * Paths default to apps/growth-operations/features/imports/
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const IMPORTS = resolve(ROOT, 'apps/growth-operations/features/imports');

const LEAD_HEADERS = [
  'الاسم',
  'المنطقة/الحي',
  'النوع',
  'عدد الغرف',
  'التليفون',
  'الموبايل/واتساب',
  'العنوان',
  'حالة الموقع',
  'OTA/المنصات',
  'التقييم',
  'عدد المراجعات',
  'ملاحظات',
  'إيميل',
  'المصدر',
  'حالة التوثيق',
];

function parseTsv(text) {
  return text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0)
    .map((l) => l.split('\t'));
}

function loadCoverage() {
  const p = resolve(IMPORTS, 'dakahliaCoverage.tsv');
  if (!existsSync(p)) throw new Error(`Missing ${p}`);
  const rows = parseTsv(readFileSync(p, 'utf8'));
  return rows.slice(1).map((r) => ({
    sector: r[0] ?? '',
    unit: r[1] ?? '',
    type: r[2] ?? '',
    status: r[4] ?? '',
    rowCount: Number(r[5] || 0),
    verifiedCount: Number(r[6] || 0),
  }));
}

function loadVillages() {
  const single = resolve(IMPORTS, 'dakahliaVillages.tsv');
  if (existsSync(single)) {
    const rows = parseTsv(readFileSync(single, 'utf8'));
    return rows.slice(1).map((r) => ({ name: r[0] ?? '', parent: r[2] ?? '' }));
  }
  const villages = [];
  for (let i = 1; i <= 5; i++) {
    const part = resolve(IMPORTS, `dakahliaVillages-${i}.tsv`);
    if (!existsSync(part)) continue;
    const rows = parseTsv(readFileSync(part, 'utf8'));
    for (const r of rows) {
      if (!r[0] || r[0].startsWith('الجزء') || r[0].startsWith('إجمالي') || r[0] === 'الوحدة') continue;
      villages.push({ name: r[0], parent: r[2] ?? '' });
    }
  }
  return villages;
}

function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  return process.argv[i + 1] ?? fallback;
}

function cmdSummary() {
  const cells = loadCoverage();
  const open = cells.filter((c) => c.status === 'مفتوحة');
  const bySector = {};
  for (const c of cells) {
    bySector[c.sector] ??= { total: 0, open: 0 };
    bySector[c.sector].total++;
    if (c.status === 'مفتوحة') bySector[c.sector].open++;
  }
  console.log(`الدقهلية — إجمالي الخلايا: ${cells.length}`);
  console.log(`مفتوحة: ${open.length} · مقفولة: ${cells.length - open.length}`);
  console.log('');
  for (const [s, v] of Object.entries(bySector)) {
    console.log(`  ${s}: ${v.open}/${v.total} مفتوحة`);
  }
}

function cmdOpen() {
  const sector = arg('sector');
  const unit = arg('unit');
  const cells = loadCoverage().filter((c) => {
    if (c.status !== 'مفتوحة') return false;
    if (sector && c.sector !== sector) return false;
    if (unit && c.unit !== unit) return false;
    return true;
  });
  console.log(`خلايا مفتوحة: ${cells.length}`);
  for (const c of cells) {
    console.log(`  [${c.sector}] ${c.unit} · ${c.type}`);
  }
}

function cmdTemplate() {
  const unit = arg('unit');
  const type = arg('type');
  const rows = Number(arg('rows', '5'));
  if (!unit || !type) {
    console.error('مطلوب: --unit "..." --type "..."');
    process.exit(1);
  }
  const header = LEAD_HEADERS.join('\t');
  const blank = LEAD_HEADERS.map((h) => {
    if (h === 'المنطقة/الحي') return unit;
    if (h === 'النوع') return type;
    if (h === 'حالة التوثيق') return 'candidate';
    return '—';
  }).join('\t');
  const lines = [header, ...Array.from({ length: rows }, () => blank)];
  const out = lines.join('\n') + '\n';
  const outPath = arg('out');
  if (outPath) {
    writeFileSync(outPath, out, 'utf8');
    console.log(`كتب القالب → ${outPath}`);
  } else {
    process.stdout.write(out);
  }
}

function cmdQueries() {
  const unit = arg('unit');
  const type = arg('type');
  if (!unit || !type) {
    console.error('مطلوب: --unit "..." --type "..."');
    process.exit(1);
  }
  const villages = loadVillages().filter((v) => v.parent === unit).slice(0, 10);
  const queries = [
    `${type} ${unit} الدقهلية`,
    `${type} ${unit.replace(/^مدينة /, '').replace(/^مركز /, '')} Dakahlia`,
    `"${type}" "${unit}" هاتف OR تليفون OR واتساب`,
    `site:booking.com ${unit.replace(/^مدينة /, '')} hotel`,
    `site:yellowpages.com.eg ${type} ${unit}`,
    `site:waffari.com ${type} ${unit}`,
  ];
  for (const v of villages) {
    queries.push(`${type} ${v.name}`);
  }
  console.log(`# استعلامات بحث — ${unit} · ${type}\n`);
  for (const q of queries) {
    console.log(`- ${q}`);
  }
  console.log('\n# Google Maps (انسخ في شريط البحث)');
  console.log(`${type} near ${unit.replace(/^مدينة /, '').replace(/^مركز /, '')}, Dakahlia`);
}

function cmdChecklist() {
  const sector = arg('sector');
  if (!sector) {
    console.error('مطلوب: --sector الإقامة|السفر|العقارات|القاعات والمناسبات');
    process.exit(1);
  }
  const open = loadCoverage().filter((c) => c.status === 'مفتوحة' && c.sector === sector);
  const byUnit = new Map();
  for (const c of open) {
    const list = byUnit.get(c.unit) ?? [];
    list.push(c);
    byUnit.set(c.unit, list);
  }
  console.log(`# خلايا مفتوحة — ${sector} (${open.length})\n`);
  for (const [unit, list] of byUnit) {
    console.log(`## ${unit}`);
    for (const c of list) console.log(`- [ ] ${c.type}`);
    console.log('');
  }
}

const cmd = process.argv[2] || 'summary';
const handlers = {
  summary: cmdSummary,
  open: cmdOpen,
  template: cmdTemplate,
  queries: cmdQueries,
  checklist: cmdChecklist,
};

if (!handlers[cmd]) {
  console.log(`أوامر متاحة: ${Object.keys(handlers).join(' | ')}`);
  process.exit(1);
}
handlers[cmd]();
