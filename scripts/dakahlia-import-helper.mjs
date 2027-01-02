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
 *   pnpm tsx scripts/dakahlia-import-helper.mjs validate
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

/**
 * The matrix is split into parts so no file in this folder exceeds 40 KB, which some
 * repo tooling truncates. Use the single file when it exists, otherwise every part.
 */
function coverageFiles() {
  const files = [];
  const single = resolve(IMPORTS, 'dakahliaCoverage.tsv');
  if (existsSync(single)) {
    files.push(single);
  } else {
    for (let i = 1; i <= 20; i++) {
      const part = resolve(IMPORTS, `dakahliaCoverage-${i}.tsv`);
      if (existsSync(part)) files.push(part);
    }
  }
  if (files.length === 0) throw new Error(`Missing dakahliaCoverage.tsv (or its parts) in ${IMPORTS}`);
  return files;
}

/**
 * A cell is open unless it is closed by verified rows or by a full dated zero. A zero that
 * only covers the markaz town leaves the cell open: the villages are still unswept, so the
 * cell cannot be called closed yet.
 */
function isOpen(status) {
  const s = (status ?? '').trim();
  if (s.includes('القرى لم تُمسح') || s.includes('بلدة المركز فقط')) return true;
  return !(s.startsWith('مقفولة') || s.startsWith('صفر'));
}

/** Cells whose zero only covers the markaz town, reported separately from open cells. */
function markazOnlyZero(status) {
  const s = (status ?? '').trim();
  return s.includes('القرى لم تُمسح') || s.includes('بلدة المركز فقط');
}

function loadCoverage() {
  const cells = [];
  for (const file of coverageFiles()) {
    const rows = parseTsv(readFileSync(file, 'utf8'));
    for (const r of rows) {
      // Skip a part banner, the column header and the master summary row.
      if (!r[1] || r[0] === 'القسم' || r[0] === 'بيان') continue;
      cells.push({
        sector: r[3] ?? '',
        unit: r[1] ?? '',
        type: r[2] ?? '',
        status: r[4] ?? '',
        rowCount: Number(r[5] || 0),
        verifiedCount: r.length === 10 && /^\d+$/.test(r[6] ?? '') ? Number(r[6]) : null,
      });
    }
  }
  return cells;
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
  const open = cells.filter((c) => isOpen(c.status));
  const bySector = {};
  for (const c of cells) {
    bySector[c.sector] ??= { total: 0, open: 0 };
    bySector[c.sector].total++;
    if (isOpen(c.status)) bySector[c.sector].open++;
  }
  console.log(`الدقهلية — إجمالي الخلايا: ${cells.length}`);
  console.log(`مفتوحة: ${open.length} · مقفولة: ${cells.length - open.length}`);
  const markazOnly = cells.filter((c) => markazOnlyZero(c.status)).length;
  console.log(`من المفتوحة: ${markazOnly} خلية صفرها مؤرخ على بلدة المركز فقط (القرى لسه ما اتمسحتش)`);
  console.log('');
  for (const [s, v] of Object.entries(bySector)) {
    console.log(`  ${s}: ${v.open}/${v.total} مفتوحة`);
  }
}

function cmdOpen() {
  const sector = arg('sector');
  const unit = arg('unit');
  const cells = loadCoverage().filter((c) => {
    if (!isOpen(c.status)) return false;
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
  const open = loadCoverage().filter((c) => isOpen(c.status) && c.sector === sector);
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

function cmdValidate() {
  const coveragePaths = coverageFiles();
  const unitsPath = resolve(IMPORTS, 'dakahliaUnits.tsv');
  if (!existsSync(unitsPath)) throw new Error(`Missing ${unitsPath}`);

  const coverageText = coveragePaths.map((f) => readFileSync(f, 'utf8')).join('\n');
  const unitsText = readFileSync(unitsPath, 'utf8');

  for (const bad of ['إجمالي:', 'أسماء القرى مستخرجة', 'PLACEHOLDER']) {
    if (coverageText.includes(bad)) throw new Error(`coverage contains forbidden text: ${bad}`);
    if (unitsText.includes(bad)) throw new Error(`units contains forbidden text: ${bad}`);
  }

  const cells = loadCoverage();
  if (cells.length !== 836) {
    throw new Error(`Expected 836 coverage cells, got ${cells.length}`);
  }

  const unitsRows = parseTsv(unitsText).slice(1).filter((r) => r[0] && !r[0].startsWith('إجمالي'));
  if (unitsRows.length !== 38) {
    throw new Error(`Expected 38 coverage units in dakahliaUnits.tsv, got ${unitsRows.length}`);
  }

  const unitNames = new Set(unitsRows.map((r) => r[0]));
  const cellUnits = new Set(cells.map((c) => c.unit));
  for (const u of cellUnits) {
    if (!unitNames.has(u)) throw new Error(`Coverage unit missing from units file: ${u}`);
  }
  for (const u of unitNames) {
    if (!cellUnits.has(u)) throw new Error(`Units file has unit with no coverage cells: ${u}`);
  }

  const byUnit = new Map();
  for (const c of cells) {
    const set = byUnit.get(c.unit) ?? new Set();
    set.add(c.type);
    byUnit.set(c.unit, set);
  }
  for (const [u, types] of byUnit) {
    if (types.size !== 22) {
      throw new Error(`Unit ${u} has ${types.size} types, expected 22`);
    }
  }

  const pairs = new Set();
  for (const c of cells) {
    const key = `${c.unit}\t${c.type}`;
    if (pairs.has(key)) throw new Error(`Duplicate coverage cell: ${key}`);
    pairs.add(key);
  }

  const open = cells.filter((c) => isOpen(c.status)).length;
  console.log('validate: OK');
  console.log(`  cells: ${cells.length}`);
  console.log(`  units: ${unitsRows.length}`);
  console.log(`  open: ${open}`);
  console.log(`  closed: ${cells.length - open}`);
}

const cmd = process.argv[2] || 'summary';
const handlers = {
  summary: cmdSummary,
  open: cmdOpen,
  template: cmdTemplate,
  queries: cmdQueries,
  checklist: cmdChecklist,
  validate: cmdValidate,
};

if (!handlers[cmd]) {
  console.log(`أوامر متاحة: ${Object.keys(handlers).join(' | ')}`);
  process.exit(1);
}
handlers[cmd]();
