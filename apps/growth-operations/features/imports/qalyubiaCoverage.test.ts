import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');
const table = (text: string) =>
  text
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => line.split('\t'));
const field = (row: readonly string[] | undefined, index: number) => row?.[index] ?? '';

const EXPECTED_UNITS = 18;
const EXPECTED_TYPES = 22;
const EXPECTED_CELLS = EXPECTED_UNITS * EXPECTED_TYPES; // 396
const EXPECTED_VILLAGES = 195;

const EXPECTED_TYPE_SET = new Set([
  // إقامة
  'فندق',
  'ريزورت',
  'هوستل',
  'جيست هاوس',
  'شقق فندقية',
  'شقق مفروشة',
  // سفر
  'وكالات سفر وسياحة',
  'حج وعمرة',
  'خدمات تأشيرات',
  'تذاكر طيران',
  'تأجير سيارات',
  'سياحة دينية',
  // عقارات
  'مطور عقاري',
  'وسيط/معرض عقاري',
  'إدارة أملاك',
  'تسويق عقاري',
  'مقاولات',
  // قاعات
  'قاعات أفراح',
  'قاعات مؤتمرات',
  'نوادي وبيتشات',
  'عائمات ومراكب نيلية',
  'مكتب بيع وحجز',
]);

describe('Qalyubia coverage scaffold', () => {
  const unitsRaw = table(read('./qalyubiaUnits.tsv'));
  const coverageRaw = table(read('./qalyubiaCoverage.tsv'));
  const villagesRaw = table(read('./qalyubiaVillages.tsv'));

  const unitsHeader = unitsRaw[0];
  const units = unitsRaw.slice(1);
  const coverageHeader = coverageRaw[0];
  const cells = coverageRaw.slice(1);
  // villages file may end with note lines that are not data rows
  const villages = villagesRaw.slice(1);

  it('has the expected coverage-unit count and all marked as coverage units', () => {
    expect(units).toHaveLength(EXPECTED_UNITS);
    for (const row of units) {
      expect(field(row, 6), field(row, 0)).toBe('نعم');
    }
  });

  it('has no footer/summary data rows inside the units table', () => {
    // every data row must have a non-empty official code
    for (const row of units) {
      expect((field(row, 3) ?? '').trim().length, field(row, 0)).toBeGreaterThan(0);
    }
  });

  it('coverage matrix is exactly 18 × 22 = 396 open cells with unique pairs', () => {
    expect(cells).toHaveLength(EXPECTED_CELLS);

    const pairs = new Set<string>();
    const unitNames = new Set(units.map((r) => field(r, 0)));
    const typesSeen = new Set<string>();

    for (const row of cells) {
      const unit = field(row, 1);
      const type = field(row, 2);
      const status = field(row, 4);

      expect(unitNames.has(unit), `unknown unit in coverage: ${unit}`).toBe(true);
      expect(EXPECTED_TYPE_SET.has(type), `unknown type: ${type}`).toBe(true);
      expect(status).toBe('مفتوحة');

      const key = `${unit}\t${type}`;
      expect(pairs.has(key), `duplicate cell: ${key}`).toBe(false);
      pairs.add(key);
      typesSeen.add(type);
    }

    expect(pairs.size).toBe(EXPECTED_CELLS);
    expect(typesSeen.size).toBe(EXPECTED_TYPES);
  });

  it('every coverage unit appears exactly 22 times in the matrix', () => {
    const counts = new Map<string, number>();
    for (const row of cells) {
      counts.set(field(row, 1), (counts.get(field(row, 1)) ?? 0) + 1);
    }
    for (const u of units.map((r) => field(r, 0))) {
      expect(counts.get(u), u).toBe(EXPECTED_TYPES);
    }
  });

  it('contains only the expected village records with unique six-digit codes', () => {
    expect(villages).toHaveLength(EXPECTED_VILLAGES);
    const codes = new Set<string>();
    for (const row of villages) {
      expect(row, field(row, 0)).toHaveLength(8);
      expect(field(row, 1), field(row, 0)).toBe('قرية');
      expect(field(row, 6), field(row, 0)).toBe('لا');
      const code = field(row, 3).trim();
      expect(code, field(row, 0)).toMatch(/^\\d{6}$/);
      expect(codes.has(code), `duplicate village code: ${code}`).toBe(false);
      codes.add(code);
    }
    expect(codes.size).toBe(EXPECTED_VILLAGES);
  });

  it('village counts per parent match the numbers declared on the units rows', () => {
    const declared = new Map<string, number>();
    for (const row of units) {
      const n = field(row, 5);
      if (n && n !== '—' && /^\d+$/.test(n.trim())) {
        declared.set(field(row, 0), Number(n));
      }
    }

    // Qaha villages are parented under "مدينة قها" in the villages file
    const actual = new Map<string, number>();
    for (const row of villages) {
      const parent = field(row, 2);
      actual.set(parent, (actual.get(parent) ?? 0) + 1);
    }

    // Centers that declare a village count must match
    for (const [center, n] of declared) {
      // مدينة قها declares on the city row; villages use "مدينة قها"
      const key = center === 'مدينة قها' ? 'مدينة قها' : center;
      expect(actual.get(key) ?? 0, center).toBe(n);
    }
  });

  it('headers are stable', () => {
    expect(field(unitsHeader, 0)).toBe('الوحدة');
    expect(field(coverageHeader, 0)).toBe('القسم');
    expect(field(coverageHeader, 4)).toBe('الحالة');
  });
});
