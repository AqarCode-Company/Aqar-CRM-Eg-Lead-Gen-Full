import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = new URL('../apps/growth-operations/features/imports/', import.meta.url);

function readTsv(file) {
  const content = readFileSync(new URL(file, root), 'utf8').replace(/^\uFEFF/, '');
  const lines = content.split(/\r?\n/).filter((line) => line && !line.startsWith('تنبيه:'));
  const [header, ...rows] = lines;
  return {
    header: header.split('\t'),
    rows: rows.map((line, index) => {
      const values = line.split('\t');
      assert.equal(values.length, header.split('\t').length, `${file}: malformed TSV row ${index + 2}`);
      return values;
    }),
  };
}

test('Damietta coverage scaffold stays complete, internally consistent, and intentionally open', () => {
  const unitsFile = readTsv('damiettaUnits.tsv');
  const villagesFile = readTsv('damiettaVillages.tsv');
  const coverageFile = readTsv('damiettaCoverage.tsv');

  assert.deepEqual(unitsFile.header, [
    'الوحدة', 'النوع', 'تابع لـ', 'الرمز الرسمي', 'عدد الوحدات المحلية',
    'عدد القرى', 'وحدة تغطية؟', 'المصدر',
  ]);
  assert.deepEqual(villagesFile.header, unitsFile.header);
  assert.deepEqual(coverageFile.header, [
    'القسم', 'الوحدة', 'النوع', 'الخط', 'الحالة', 'عدد الصفوف',
    'عدد verified', 'المسارات', 'التاريخ', 'المصدر',
  ]);

  const units = unitsFile.rows;
  const villages = villagesFile.rows;
  const coverage = coverageFile.rows;
  assert.equal(units.length, 16, 'Damietta must contain exactly 16 coverage units');
  assert.equal(new Set(units.map((row) => row[0])).size, units.length, 'coverage unit names must be unique');
  assert.ok(units.every((row) => row[6] === 'نعم'), 'every listed unit must be a coverage unit');

  const categories = {
    'الإقامة': ['فندق', 'ريزورت', 'هوستل', 'جيست هاوس', 'شقق فندقية', 'شقق مفروشة'],
    'السفر': ['وكالات سفر وسياحة', 'حج وعمرة', 'خدمات تأشيرات', 'تذاكر طيران', 'تأجير سيارات', 'سياحة دينية'],
    'العقارات': ['مطور عقاري', 'وسيط/معرض عقاري', 'إدارة أملاك', 'تسويق عقاري', 'مقاولات'],
    'القاعات والمناسبات': ['قاعات أفراح', 'قاعات مؤتمرات', 'نوادي وبيتشات', 'عائمات ومراكب نيلية', 'مكتب بيع وحجز'],
  };
  const expectedTypes = Object.values(categories).flat();
  assert.equal(expectedTypes.length, 22);
  assert.deepEqual([...new Set(coverage.map((row) => row[2]))].sort(), [...expectedTypes].sort());

  const unitNames = new Set(units.map((row) => row[0]));
  const coveragePairs = coverage.map((row) => `${row[1]}\u0000${row[2]}`);
  assert.equal(coverage.length, 352, '16 units × 22 types must produce 352 cells');
  assert.equal(new Set(coveragePairs).size, 352, 'each unit/type cell must occur exactly once');
  assert.ok(coverage.every((row) => unitNames.has(row[1])), 'coverage rows must reference known units');
  assert.ok(coverage.every((row) => categories[row[0]]?.includes(row[2])), 'each type must belong to its declared category');
  assert.ok(coverage.every((row) => row[3] === (row[0] === 'القاعات والمناسبات' ? 'القاعات' : row[0])), 'coverage lane must match its category');
  assert.ok(coverage.every((row) => row[4] === 'مفتوحة'), 'scaffold cells must not be closed without evidence');
  assert.ok(coverage.every((row) => row[5] === '0' && row[6] === '0' && row[7] === '—' && row[8] === '—' && row[9] === '—'), 'empty cells must not imply researched leads or sources');

  const centers = units.filter((row) => row[1] === 'مركز');
  assert.equal(centers.length, 5, 'village counts must be anchored to the five administrative centers');
  assert.equal(villages.length, 85, 'the village register must contain 85 villages');
  assert.ok(villages.every((row) => row[1] === 'قرية' && row[6] === 'لا'), 'village rows must remain survey targets, not coverage units');
  assert.equal(new Set(villages.map((row) => row[3])).size, villages.length, 'village official codes must be unique');

  for (const center of centers) {
    const children = villages.filter((row) => row[2] === center[0]);
    assert.equal(children.length, Number(center[5]), `${center[0]} village count must match the units register`);
    assert.ok(children.every((row) => row[3].startsWith(center[3])), `${center[0]} village codes must share the center prefix`);
  }
  assert.ok(villages.every((row) => centers.some((center) => row[2] === center[0])), 'every village must belong to a known center');
});
