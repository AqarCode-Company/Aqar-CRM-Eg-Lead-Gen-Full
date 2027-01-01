/**
 * Dakahlia coverage scaffold gate (node:test).
 * Mirrors scripts/check-damietta-coverage.node.mjs for the 38×22 matrix.
 *
 * Run: pnpm run check:dakahlia-coverage
 *      node --test scripts/check-dakahlia-coverage.node.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const importsDir = fileURLToPath(new URL('../apps/growth-operations/features/imports/', import.meta.url));

function parseTsv(text) {
  return text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0)
    .map((l) => l.split('\t'));
}

function loadCoverageParts() {
  const single = join(importsDir, 'dakahliaCoverage.tsv');
  if (existsSync(single)) return [single];
  const parts = readdirSync(importsDir)
    .filter((n) => /^dakahliaCoverage-\d+\.tsv$/.test(n))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))
    .map((n) => join(importsDir, n));
  assert.ok(parts.length > 0, 'dakahliaCoverage.tsv or dakahliaCoverage-*.tsv must exist');
  return parts;
}

function isOpen(status) {
  const s = (status ?? '').trim();
  return !(s.startsWith('مقفولة') || s.startsWith('صفر'));
}

test('Dakahlia coverage matrix is complete and consistent', () => {
  const unitsPath = join(importsDir, 'dakahliaUnits.tsv');
  assert.ok(existsSync(unitsPath), 'dakahliaUnits.tsv must exist');

  const unitsText = readFileSync(unitsPath, 'utf8');
  assert.ok(!unitsText.includes('PLACEHOLDER'), 'units must not contain PLACEHOLDER');
  assert.ok(!unitsText.includes('إجمالي:'), 'units must not contain footer totals');

  const unitRows = parseTsv(unitsText)
    .slice(1)
    .filter((r) => r[0] && !r[0].startsWith('إجمالي'));
  assert.equal(unitRows.length, 38, 'exactly 38 coverage units');
  const unitNames = new Set(unitRows.map((r) => r[0]));
  assert.equal(unitNames.size, 38, 'unit names must be unique');

  const categories = {
    الإقامة: ['فندق', 'ريزورت', 'هوستل', 'جيست هاوس', 'شقق فندقية', 'شقق مفروشة'],
    السفر: ['وكالات سفر وسياحة', 'حج وعمرة', 'خدمات تأشيرات', 'تذاكر طيران', 'تأجير سيارات', 'سياحة دينية'],
    العقارات: ['مطور عقاري', 'وسيط/معارض عقاري', 'إدارة أملاك', 'تسويق عقاري', 'مقاولات'],
    'القاعات والمناسبات': ['قاعات أفراح', 'قاعات مؤتمرات', 'نوادي وبيتشات', 'عائمات ومراكب نيلية', 'مكاتب بيع وحجز'],
  };
  const expectedTypes = new Set(Object.values(categories).flat());
  assert.equal(expectedTypes.size, 22);

  const cells = [];
  for (const file of loadCoverageParts()) {
    for (const r of parseTsv(readFileSync(file, 'utf8'))) {
      if (!r[1] || r[0] === 'القسم' || r[0] === 'بيان') continue;
      cells.push({
        unit: r[1],
        type: r[2],
        lane: r[3],
        status: r[4] ?? '',
      });
    }
  }

  assert.equal(cells.length, 836, '38 units × 22 types = 836 cells');

  const pairs = new Set();
  for (const c of cells) {
    assert.ok(unitNames.has(c.unit), `unknown unit in coverage: ${c.unit}`);
    assert.ok(expectedTypes.has(c.type), `unknown type: ${c.type}`);
    const key = `${c.unit}\0${c.type}`;
    assert.ok(!pairs.has(key), `duplicate cell: ${c.unit} × ${c.type}`);
    pairs.add(key);
  }
  assert.equal(pairs.size, 836);

  for (const name of unitNames) {
    const types = cells.filter((c) => c.unit === name).map((c) => c.type);
    assert.equal(new Set(types).size, 22, `${name} must have 22 types`);
  }

  const open = cells.filter((c) => isOpen(c.status)).length;
  const closed = cells.length - open;
  assert.ok(closed >= 0 && open + closed === 836);
  // Scaffolding may close cells only with verified evidence or dated zeros.
  assert.ok(open >= 800, `expected most cells open on a scaffolding PR, got open=${open}`);
});
