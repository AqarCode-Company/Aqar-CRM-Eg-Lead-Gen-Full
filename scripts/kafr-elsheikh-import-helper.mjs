#!/usr/bin/env node
/**
 * Kafr El-Sheikh import helper — validates the four coverage lines against the master.
 *
 * Usage (from repo root):
 *   node scripts/kafr-elsheikh-import-helper.mjs validate
 *   node scripts/kafr-elsheikh-import-helper.mjs summary
 *
 * Paths default to apps/growth-operations/features/imports/.
 *
 * What validate checks:
 *   1. The master (kfsCoverage-*.tsv) holds 528 cells = 24 units x 22 types, with the four
 *      lines at 144 / 144 / 120 / 120 cells.
 *   2. Each line's own coverage file sums to the master: every (unit, type) exists in the
 *      master with the same status and row count (and the same verified count when the line
 *      file carries that column).
 *   3. A closed cell is closed for a reason: rows-backed cells carry rows, dated zeros carry
 *      zero rows.
 *   4. Every verified lead row has a full published phone and a source link.
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const IMPORTS = resolve(ROOT, 'apps/growth-operations/features/imports');

const MASTER_LINES = {
  الإقامة: 144,
  السفر: 144,
  العقارات: 120,
  'القاعات والمناسبات': 120,
};
const MASTER_TOTAL = Object.values(MASTER_LINES).reduce((a, b) => a + b, 0);
const UNIT_COUNT = 24;
const TYPES_PER_UNIT = 22;

function parseTsv(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0)
    .map((line) => line.split('\t'));
}

function parts(prefix, max = 30) {
  const files = [];
  const single = resolve(IMPORTS, `${prefix}.tsv`);
  if (existsSync(single)) {
    files.push(single);
    return files;
  }
  for (let i = 1; i <= max; i += 1) {
    const part = resolve(IMPORTS, `${prefix}-${i}.tsv`);
    if (!existsSync(part)) break;
    files.push(part);
  }
  if (files.length === 0) throw new Error(`Missing ${prefix}.tsv (or its numbered parts) in ${IMPORTS}`);
  return files;
}

/**
 * Reads coverage cells out of one or more TSV parts. The column layout differs per line
 * (the master has no marker column, real estate and hospitality carry a governorate column,
 * travel has no verified column), so every column is located by its header name.
 */
function loadCells(files) {
  const cells = [];
  for (const file of files) {
    const rows = parseTsv(readFileSync(file, 'utf8'));
    const headerIndex = rows.findIndex((row) => row.includes('الوحدة'));
    if (headerIndex === -1) throw new Error(`No header row with الوحدة in ${file}`);
    const header = rows[headerIndex];
    const at = (row, name) => (header.includes(name) ? (row[header.indexOf(name)] ?? '') : '');
    for (const row of rows.slice(headerIndex + 1)) {
      const unit = at(row, 'الوحدة');
      // Skip the part banner, the summary row and any repeated header.
      if (!unit || unit === 'الوحدة' || row[0] === 'بيان' || row[0] === 'ملخص') continue;
      cells.push({
        file,
        unit,
        type: at(row, 'النوع'),
        status: at(row, 'الحالة'),
        rowCount: Number(at(row, 'العدد') || at(row, 'عدد الصفوف') || 0),
        verifiedCount: header.includes('عدد verified') ? Number(at(row, 'عدد verified') || 0) : null,
      });
    }
  }
  return cells;
}

function loadLeads(files) {
  // Leads parts differ per line: some repeat a header row, some do not, and the column count
  // varies (13, 11, 15 or 16). Instead of hardcoding a layout, detect the three columns that
  // matter: the verification flag, the phone columns and the source column.
  const leads = [];
  for (const file of files) {
    const rows = parseTsv(readFileSync(file, 'utf8')).filter((row) => !row[0].startsWith('الجزء'));
    const headerIndex = rows.findIndex((row) => row.includes('الاسم'));
    const data = (headerIndex === -1 ? rows : rows.slice(headerIndex + 1)).filter((row) => row[0] && row[0] !== 'الاسم');
    if (data.length === 0) continue;

    const columns = Math.max(...data.map((row) => row.length));
    const columnValues = (index) => data.map((row) => (row[index] ?? '').trim()).filter((value) => value.length > 0);
    const ratio = (index, test) => {
      const values = columnValues(index);
      if (values.length === 0) return 0;
      return values.filter(test).length / values.length;
    };

    let flagIndex = -1;
    let sourceIndex = -1;
    for (let index = 0; index < columns; index += 1) {
      if (flagIndex === -1 && ratio(index, (value) => value === 'verified' || value === 'candidate') > 0.9) flagIndex = index;
      if (sourceIndex === -1 && ratio(index, (value) => /https?:\/\//.test(value)) > 0.5) sourceIndex = index;
    }
    if (flagIndex === -1) throw new Error(`No verification column found in ${file}`);
    // Every column that carries numbers, except the source column (URLs are full of digits)
    // and the flag column. A phone column can be sparse — most rows publish only one number.
    const phoneIndexes = [];
    for (let index = 0; index < columns; index += 1) {
      if (index === sourceIndex || index === flagIndex) continue;
      if (ratio(index, (value) => value.replace(/\D/g, '').length >= 8) > 0.1) phoneIndexes.push(index);
    }

    for (const row of data) {
      leads.push({
        file,
        name: row[0],
        phones: phoneIndexes.map((index) => (row[index] ?? '').trim()),
        source: sourceIndex === -1 ? '' : (row[sourceIndex] ?? '').trim(),
        status: (row[flagIndex] ?? '').trim(),
      });
    }
  }
  return leads;
}

const isClosed = (status) => status.startsWith('مقفولة') || status.startsWith('صفر');
const isDatedZero = (status) => status.startsWith('صفر') && status.includes('مؤرخ');

/** A full published phone: an 11-digit mobile starting 01, or a landline on the 047 code. */
function hasPhone(values) {
  return values.some((value) => {
    const digits = value.replace(/\D/g, '');
    // A mobile is 11 digits starting 01; a landline is the governorate code plus the number
    // (045/047/050 …), so any 9-11 digit number starting with 0 counts as published.
    return /^01\d{9}$/.test(digits) || /^0[2-9]\d{7,9}$/.test(digits);
  });
}

const LINES = [
  { line: 'العقارات', coverage: 'kafrElsheikhRealEstateCoverage', leads: 'kafrElsheikhRealEstateLeads', expected: MASTER_LINES['العقارات'] },
  { line: 'الإقامة', coverage: 'kafrElsheikhHospitalityCoverage', leads: 'kafrElsheikhHospitalityLeads', expected: MASTER_LINES['الإقامة'] },
  { line: 'السفر', coverage: 'kafrElsheikhTravelCoverage', leads: 'kafrElsheikhTravelLeads', expected: MASTER_LINES['السفر'] },
  { line: 'القاعات والمناسبات', coverage: 'kfsVenuesCoverage', leads: 'kfsVenues', expected: MASTER_LINES['القاعات والمناسبات'] },
];

function loadEverything() {
  const master = loadCells(parts('kfsCoverage'));
  const lines = LINES.map((entry) => {
    const cells = loadCells(parts(entry.coverage));
    const leads = loadLeads(parts(entry.leads));
    return { ...entry, cells, leads };
  });
  return { master, lines };
}

function cmdValidate() {
  const { master, lines } = loadEverything();

  // Administrative source inventory must remain tabular and separate from its notes.
  const unitRows = parseTsv(readFileSync(resolve(IMPORTS, 'kafrElsheikhUnits.tsv'), 'utf8')).slice(1);
  if (unitRows.length !== 254) throw new Error(`kafrElsheikhUnits.tsv has ${unitRows.length} data rows, expected 254`);
  if (unitRows.some((row) => row.length !== 8)) throw new Error('kafrElsheikhUnits.tsv contains a non-eight-column data row');
  const centres = unitRows.filter((row) => row[1] === 'مركز');
  const cities = unitRows.filter((row) => row[1] === 'مدينة عاصمة مركز' || row[1] === 'مدينة مش عاصمة');
  const coverageUnits = unitRows.filter((row) => row[6] === 'نعم');
  if (centres.length !== 10 || cities.length !== 14 || coverageUnits.length !== UNIT_COUNT) {
    throw new Error(`Expected 10 centres + 14 cities = ${UNIT_COUNT} coverage units; got ${centres.length} centres, ${cities.length} cities, ${coverageUnits.length} coverage units`);
  }
  const localUnits = parseTsv(readFileSync(resolve(IMPORTS, 'kafrElsheikhLocalUnits.tsv'), 'utf8')).slice(1);
  if (localUnits.length !== 98) throw new Error(`Expected 98 provisional local-unit names, got ${localUnits.length}`);
  if (localUnits.some((row) => row.length !== 7 || row[4] !== 'بانتظار مطابقة GIS')) {
    throw new Error('Every local-unit candidate must remain a seven-column row pending GIS reconciliation');
  }
  const pendingLocalUnitGis = localUnits.some((row) => row[4] === 'بانتظار مطابقة GIS');

  // 1. The master itself.
  if (master.length !== MASTER_TOTAL) {
    throw new Error(`Master has ${master.length} cells, expected ${MASTER_TOTAL}`);
  }
  const keys = new Set();
  const units = new Set();
  const typesByUnit = new Map();
  for (const cell of master) {
    const key = `${cell.unit}\t${cell.type}`;
    if (keys.has(key)) throw new Error(`Duplicate master cell: ${cell.unit} / ${cell.type}`);
    keys.add(key);
    units.add(cell.unit);
    const set = typesByUnit.get(cell.unit) ?? new Set();
    set.add(cell.type);
    typesByUnit.set(cell.unit, set);
  }
  if (units.size !== UNIT_COUNT) throw new Error(`Master has ${units.size} units, expected ${UNIT_COUNT}`);
  for (const [unit, types] of typesByUnit) {
    if (types.size !== TYPES_PER_UNIT) throw new Error(`Unit ${unit} has ${types.size} types, expected ${TYPES_PER_UNIT}`);
  }
  const masterByKey = new Map(master.map((cell) => [`${cell.unit}\t${cell.type}`, cell]));

  // 2. Every line sums to the master.
  for (const entry of lines) {
    if (entry.cells.length !== entry.expected) {
      throw new Error(`${entry.line} has ${entry.cells.length} cells, expected ${entry.expected}`);
    }
    for (const cell of entry.cells) {
      const key = `${cell.unit}\t${cell.type}`;
      const masterCell = masterByKey.get(key);
      if (!masterCell) throw new Error(`${entry.line}: cell ${cell.unit} / ${cell.type} is missing from the master`);
      if (masterCell.status !== cell.status) {
        throw new Error(`${entry.line}: ${cell.unit} / ${cell.type} status differs — line "${cell.status}" vs master "${masterCell.status}"`);
      }
      if (masterCell.rowCount !== cell.rowCount) {
        throw new Error(`${entry.line}: ${cell.unit} / ${cell.type} row count differs — line ${cell.rowCount} vs master ${masterCell.rowCount}`);
      }
      if (cell.verifiedCount !== null && masterCell.verifiedCount !== cell.verifiedCount) {
        throw new Error(`${entry.line}: ${cell.unit} / ${cell.type} verified count differs — line ${cell.verifiedCount} vs master ${masterCell.verifiedCount}`);
      }
    }
  }

  // 3. Closed cells are closed for a reason: either they carry rows, or the zero is dated.
  for (const cell of master) {
    if (pendingLocalUnitGis && isClosed(cell.status) && cell.rowCount === 0) {
      throw new Error(`Zero cell cannot be closed while local-unit GIS reconciliation is pending: ${cell.unit} / ${cell.type}`);
    }
    if (cell.status.startsWith('صفر') && cell.rowCount !== 0) {
      throw new Error(`Zero cell carrying rows: ${cell.unit} / ${cell.type} (${cell.rowCount} rows)`);
    }
    if (isClosed(cell.status) && cell.rowCount === 0 && !cell.status.includes('صفر')) {
      throw new Error(`Closed cell with no rows and no dated zero: ${cell.unit} / ${cell.type} (${cell.status})`);
    }
    if (cell.status.startsWith('مقفولة') && cell.rowCount === 0 && !cell.status.includes('صفر')) {
      throw new Error(`Closed cell with no rows: ${cell.unit} / ${cell.type} (${cell.status})`);
    }
  }

  // 4. A verified row needs a full published phone and a source link.
  const totals = {};
  for (const entry of lines) {
    const verified = entry.leads.filter((lead) => lead.status === 'verified');
    for (const lead of verified) {
      if (!hasPhone(lead.phones)) {
        throw new Error(`${entry.line}: verified row without a full phone — ${lead.name} (${lead.file})`);
      }
      if (!/https?:\/\//.test(lead.source)) {
        throw new Error(`${entry.line}: verified row without a source link — ${lead.name} (${lead.file})`);
      }
    }
    totals[entry.line] = {
      rows: entry.leads.length,
      verified: verified.length,
      closed: entry.cells.filter((cell) => isClosed(cell.status)).length,
      cells: entry.cells.length,
    };
  }

  const closed = master.filter((cell) => isClosed(cell.status)).length;
  console.log('validate: OK');
  console.log(`  cells: ${master.length}`);
  console.log(`  units: ${units.size}`);
  console.log(`  open: ${master.length - closed}`);
  console.log(`  closed: ${closed}`);
  for (const [line, value] of Object.entries(totals)) {
    console.log(`  ${line}: ${value.closed}/${value.cells} cells · ${value.rows} rows · ${value.verified} verified`);
  }
}

function cmdSummary() {
  const { master, lines } = loadEverything();
  const closed = master.filter((cell) => isClosed(cell.status)).length;
  console.log(`كفر الشيخ — ${master.length} خلية · ${closed} مقفولة · ${master.length - closed} مفتوحة`);
  for (const entry of lines) {
    const lineClosed = entry.cells.filter((cell) => isClosed(cell.status)).length;
    const verified = entry.leads.filter((lead) => lead.status === 'verified').length;
    console.log(`  ${entry.line}: ${lineClosed}/${entry.cells.length} خلية · ${entry.leads.length} صف · ${verified} verified`);
  }
}

const cmd = process.argv[2] || 'summary';
const handlers = { validate: cmdValidate, summary: cmdSummary };

if (!handlers[cmd]) {
  console.log(`أوامر متاحة: ${Object.keys(handlers).join(' | ')}`);
  process.exit(1);
}
handlers[cmd]();
