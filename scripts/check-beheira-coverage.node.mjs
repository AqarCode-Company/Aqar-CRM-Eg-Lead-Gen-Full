import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const importsDir = fileURLToPath(new URL('../apps/growth-operations/features/imports/', import.meta.url));
const expectedTypes = new Set([
  "فندق",
  "ريزورت",
  "هوستل",
  "جيست هاوس",
  "شقق فندقية",
  "شقق مفروشة",
  "وكالات سفر وسياحة",
  "حج وعمرة",
  "خدمات تأشيرات",
  "تذاكر طيران",
  "تأجير سيارات",
  "سياحة دينية",
  "مطور عقاري",
  "وسيط/معرض عقاري",
  "إدارة أملاك",
  "تسويق عقاري",
  "مقاولات",
  "قاعات أفراح",
  "قاعات مؤتمرات",
  "نوادي وبيتشات",
  "عائمات ومراكب نيلية",
  "مكتب بيع وحجز"
]);

function parseTsv(text) {
  return text.split(/\r?\n/).filter((line) => line.length > 0).map((line) => line.split('\t'));
}

test('Beheira units and village rows are clean and reconciled', () => {
  const units = parseTsv(readFileSync(importsDir + '/beheiraUnits.tsv', 'utf8'));
  const unitRows = units.slice(1);
  assert.equal(unitRows.length, 31, 'exactly 31 coverage units');
  const unitNames = new Set(unitRows.map((row) => row[0]));
  assert.equal(unitNames.size, 31, 'coverage unit names must be unique');
  for (const row of unitRows) {
    assert.equal(row.length, 8, 'beheiraUnits.tsv must contain only eight-column unit rows');
    assert.ok(row[0], 'every unit needs a name');
    assert.ok(row[3], row[0] + ' needs an official code');
    assert.equal(row[6], 'نعم', row[0] + ' must be a coverage unit');
  }
  const centreCounts = new Map(unitRows.filter((row) => row[1] === 'مركز').map((row) => [row[0], Number(row[5])]));
  assert.equal(centreCounts.size, 15, 'exactly 15 centre village totals');
  const villageFiles = readdirSync(importsDir).filter((name) => /^beheiraVillages-\d+\.tsv$/.test(name)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  assert.equal(villageFiles.length, 5, 'the village inventory must use five numbered parts');
  const villages = [];
  for (const name of villageFiles) {
    const rows = parseTsv(readFileSync(importsDir + '/' + name, 'utf8'));
    assert.deepEqual(rows[0], units[0], name + ' must use the shared village header');
    for (const row of rows.slice(1)) {
      assert.equal(row.length, 8, name + ' contains a non-tabular row');
      assert.equal(row[1], 'قرية', name + ' contains a non-village row');
      assert.match(row[3] ?? '', /^\d{6}$/, name + ' contains a non-six-digit official code');
      assert.equal(row[6], 'لا', row[0] + ' is a village, not a coverage unit');
      assert.ok(unitNames.has(row[2]), row[0] + ' has an unknown parent unit: ' + row[2]);
      villages.push(row);
    }
  }
  assert.equal(villages.length, 554, 'the import inventory must contain 554 village rows');
  assert.equal(new Set(villages.map((row) => row[3])).size, 554, 'village codes must be unique');
  const actualByParent = new Map();
  for (const row of villages) actualByParent.set(row[2], (actualByParent.get(row[2]) ?? 0) + 1);
  for (const [centre, expected] of centreCounts) assert.equal(actualByParent.get(centre) ?? 0, expected, centre + ' count must match its village rows');
  assert.equal(Array.from(centreCounts.values()).reduce((sum, count) => sum + count, 0), 520);
  assert.equal(villages.length - 520, 34, 'the remaining rows belong to city units');
});

test('Beheira master matrix has 682 unique unit/type cells', () => {
  const coverageFiles = readdirSync(importsDir).filter((name) => /^beheiraCoverage-\d+\.tsv$/.test(name)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  assert.equal(coverageFiles.length, 3, 'the master matrix must use three numbered parts');
  const cells = [];
  for (const name of coverageFiles) {
    const rows = parseTsv(readFileSync(importsDir + '/' + name, 'utf8'));
    const headerIndex = rows.findIndex((row) => row[0] === 'القسم');
    assert.ok(headerIndex >= 0, name + ' needs a coverage header');
    for (const row of rows.slice(headerIndex + 1)) {
      assert.equal(row.length, 10, name + ' contains a non-cell row');
      cells.push(row);
    }
  }
  assert.equal(cells.length, 682, '31 units × 22 types = 682 cells');
  const pairs = new Set();
  const units = new Set();
  for (const row of cells) {
    assert.ok(expectedTypes.has(row[2]), 'unexpected business type: ' + row[2]);
    const key = row[1] + '\0' + row[2];
    assert.ok(!pairs.has(key), 'duplicate coverage cell: ' + key);
    pairs.add(key);
    units.add(row[1]);
  }
  assert.equal(units.size, 31);
  assert.equal(pairs.size, 682);
  for (const unit of units) {
    const unitCells = cells.filter((row) => row[1] === unit);
    assert.equal(unitCells.length, 22, unit + ' needs all 22 types');
    assert.equal(new Set(unitCells.map((row) => row[2])).size, 22, unit + ' has duplicate/missing types');
  }
});
