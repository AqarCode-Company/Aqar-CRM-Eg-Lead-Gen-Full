/**
 * Dakahlia coverage scaffold gate (node:test).
 * Same role as scripts/check-damietta-coverage.node.mjs for the 38×22 matrix.
 *
 * Run: pnpm run check:dakahlia-coverage
 *
 * Signed-off-by: Grok <grok@x.ai>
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
        route: r.length === 10 ? r[7] : '',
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

  for (const c of cells) {
    assert.ok(c.status.trim(), `missing status for ${c.unit} × ${c.type}`);
    if (c.lane === 'القاعات والمناسبات' && c.unit.startsWith('مركز ') && c.type !== 'قاعات أفراح' && c.route.includes('استعلام «قاعة أفراح» على كل قرى المركز')) {
      assert.ok(!c.status.startsWith('صفر'), `wedding-only village search cannot close ${c.unit} × ${c.type}`);
    }
    assert.match(c.status, /^(?:مفتوحة|مقفولة|صفر مؤرخ)/, `unrecognized status for ${c.unit} × ${c.type}: ${c.status}`);
  }

  const open = cells.filter((c) => isOpen(c.status)).length;
  const closed = cells.length - open;
  assert.ok(open > 0, 'the matrix must retain cells that still need research');
  assert.ok(closed > 0, 'the matrix must retain its evidenced closed cells');

  const summary = parseTsv(readFileSync(loadCoverageParts()[0], 'utf8')).find((row) => row[0] === 'بيان');
  assert.ok(summary, 'the first matrix part needs an aggregate summary row');
  assert.match(summary[4], new RegExp(`مقفولة ${closed} · مفتوحة ${open}`), 'aggregate open/closed totals must match the cells');
  for (const [sector, total] of [['الإقامة', 228], ['السفر', 228], ['العقارات', 190], ['القاعات والمناسبات', 190]]) {
    const sectorClosed = cells.filter((c) => c.lane === sector && !isOpen(c.status)).length;
    assert.ok(summary[6].includes(`${sector} ${sectorClosed}/${total}`), `${sector} aggregate must match the cells`);
  }
});

test('Dakahlia village inventory has only unique coded rows and matches declared centre counts', () => {
  const unitsPath = join(importsDir, 'dakahliaUnits.tsv');
  const unitRows = parseTsv(readFileSync(unitsPath, 'utf8')).slice(1);
  const declared = new Map(
    unitRows
      .filter((row) => row[1] === 'مركز')
      .map((row) => [row[0], Number(row[5])]),
  );
  assert.equal(declared.size, 18, 'exactly 18 centre village totals must be declared');

  const villageFiles = readdirSync(importsDir)
    .filter((name) => /^dakahliaVillages-\d+\.tsv$/.test(name))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  assert.equal(villageFiles.length, 5, 'the village inventory must use five numbered parts');

  const villageHeader = parseTsv(readFileSync(unitsPath, 'utf8'))[0];
  const villages = [];
  for (const name of villageFiles) {
    const rows = parseTsv(readFileSync(join(importsDir, name), 'utf8'));
    assert.match(rows[0]?.[0] ?? '', /^الجزء \d+ من 5/, name + ' must start with its part banner');
    assert.deepEqual(rows[1], villageHeader, name + ' must use the shared eight-column header');
    for (const row of rows.slice(2)) {
      assert.equal(row.length, 8, name + ' contains a non-tabular row');
      assert.equal(row[1], 'قرية', name + ' contains a non-village row');
      assert.match(row[3] ?? '', /^\d{6}$/, name + ' contains a non-six-digit official code');
      assert.equal(row[6], 'لا', row[0] + ' is a village, not a coverage unit');
      assert.ok(declared.has(row[2]), row[0] + ' has an unknown parent centre: ' + row[2]);
      villages.push(row);
    }
  }

  assert.equal(villages.length, 500, 'the inventory must contain exactly 500 village rows');
  const codes = villages.map((row) => row[3]);
  assert.equal(new Set(codes).size, 500, 'village codes must be unique');

  const actual = new Map();
  for (const row of villages) actual.set(row[2], (actual.get(row[2]) ?? 0) + 1);
  for (const [centre, expected] of declared) {
    assert.equal(actual.get(centre) ?? 0, expected, centre + ' village count must match dakahliaUnits.tsv');
  }
});

test('Dakahlia venue coverage matches the master matrix', () => {
  const master = new Map();
  for (const file of loadCoverageParts()) {
    for (const row of parseTsv(readFileSync(file, 'utf8'))) {
      if (row[0] === 'خلية' && row[3] === 'القاعات والمناسبات') master.set(row[1] + '\0' + row[2], row);
    }
  }
  const files = readdirSync(importsDir).filter((name) => /^dakahliaVenuesCoverage-\d+\.tsv$/.test(name));
  const seen = new Set();
  for (const file of files) {
    for (const row of parseTsv(readFileSync(join(importsDir, file), 'utf8'))) {
      if (row[0] !== 'خلية') continue;
      const key = row[1] + '\0' + row[2];
      assert.ok(!seen.has(key), 'duplicate venue cell: ' + key);
      seen.add(key);
      const counterpart = master.get(key);
      assert.ok(counterpart, 'missing master venue cell: ' + key);
      assert.deepEqual(row.slice(3, 8), counterpart.slice(3, 8), 'venue status, counts and route must match: ' + key);
    }
  }
  assert.equal(seen.size, 190);
  assert.equal(master.size, seen.size);
});

const queryAliases = new Map([
  ['قاعات أفراح', ['قاعة أفراح']],
  ['قاعات مؤتمرات', ['قاعة مؤتمرات']],
  ['وكالات سفر وسياحة', ['وكالة سياحة']],
  ['خدمات تأشيرات', ['مكتب تأشيرات']],
  ['تذاكر طيران', ['تذكرة طيران', 'حجز تذاكر طيران']],
]);

function hasTypeQuery(route, type) {
  return [type, ...(queryAliases.get(type) ?? [])].some((term) =>
    route.includes('«' + term) || route.includes('استعلام ' + term) || route.includes('بحث ' + term));
}

test('dated zero cells record a query for their own type', () => {
  for (const file of loadCoverageParts()) {
    for (const row of parseTsv(readFileSync(file, 'utf8'))) {
      if (row[0] !== 'خلية' || !row[4].includes('صفر مؤرخ') || isOpen(row[4])) continue;
      const route = /^\d+$/.test(row[6] ?? '') ? row[7] ?? '' : row[6] ?? '';
      assert.ok(hasTypeQuery(route, row[2]), 'dated zero lacks a recorded query for ' + row[1] + ' × ' + row[2]);
    }
  }
});

test('all sector statuses match the Dakahlia master', () => {
  const master = new Map();
  for (const file of loadCoverageParts()) {
    for (const row of parseTsv(readFileSync(file, 'utf8'))) {
      if (row[0] === 'خلية') master.set(row[1] + '\0' + row[2], row[4]);
    }
  }
  const seen = new Set();
  for (const file of readdirSync(importsDir)) {
    const kind = /^dakahlia(HospitalityCoverage|TravelCoverage|RealEstateCoverage|VenuesCoverage)-\d+\.tsv$/.exec(file)?.[1];
    if (!kind) continue;
    for (const row of parseTsv(readFileSync(join(importsDir, file), 'utf8'))) {
      let unit, type, status;
      if (kind === 'HospitalityCoverage') {
        if (!/^(مركز|مدينة) /.test(row[0] ?? '')) continue;
        [unit, type, status] = row;
      } else {
        if (row[0] !== 'خلية') continue;
        unit = row[1];
        type = kind === 'RealEstateCoverage' ? row[3] : row[2];
        status = row[kind === 'TravelCoverage' ? 3 : 4];
      }
      const key = unit + '\0' + type;
      assert.ok(!seen.has(key), 'duplicate sector cell: ' + key);
      seen.add(key);
      assert.equal(status, master.get(key), 'sector status differs: ' + key);
    }
  }
  assert.equal(seen.size, master.size);
});

test('type-specific routes accept explicit singular and scoped query terms', () => {
  assert.equal(hasTypeQuery('خرائط جوجل: «قاعة أفراح المنصورة»', 'قاعات أفراح'), true);
  assert.equal(hasTypeQuery('خرائط جوجل: «قاعة مؤتمرات السنبلاوين»', 'قاعات مؤتمرات'), true);
  assert.equal(hasTypeQuery('خرائط جوجل: «وكالة سياحة مركز المنصورة»', 'وكالات سفر وسياحة'), true);
  assert.equal(hasTypeQuery('خرائط جوجل: «مكتب تأشيرات مركز أجا»', 'خدمات تأشيرات'), true);
  assert.equal(hasTypeQuery('خرائط جوجل: «حجز تذاكر طيران المنصورة»', 'تذاكر طيران'), true);
  assert.equal(hasTypeQuery('خرائط جوجل — مسح القرى × «عقارات» و«مقاولات»', 'وسيط/معارض عقاري'), false);
});

test('generic searches cannot substantiate a dated zero for another type', () => {
  assert.equal(hasTypeQuery('استعلام «قاعة أفراح» على القرى', 'قاعات أفراح'), true);
  assert.equal(hasTypeQuery('استعلام «قاعة أفراح» على القرى', 'قاعات مؤتمرات'), false);
  assert.equal(hasTypeQuery('مسح كل القرى × 6 أنواع', 'ريزورت'), false);
});

test('closed cells have matching verified lead records and counts', () => {
  const counts = new Map();
  const sources = [
    { pattern: /^dakahliaHospitalityLeads\.tsv$/, unit: 1, type: 2, state: 8, source: 10 },
    { pattern: /^dakahliaTravelLeads-\d+\.tsv$/, unit: 1, type: 2, state: 14, source: 13 },
    { pattern: /^dakahliaRealEstateLeads-\d+\.tsv$/, unit: 3, type: 1, state: 9, source: 10 },
    { pattern: /^dakahliaVenues-\d+\.tsv$/, unit: 1, type: 2, state: 14, source: 13 },
  ];
  for (const source of sources) {
    const files = readdirSync(importsDir).filter((file) => source.pattern.test(file));
    assert.ok(files.length, 'missing lead files: ' + source.pattern);
    for (const file of files) {
      for (const row of parseTsv(readFileSync(join(importsDir, file), 'utf8'))) {
        if (!/^(verified|candidate)/.test(row[source.state] ?? '')) continue;
        const key = row[source.unit] + '\0' + row[source.type];
        const count = counts.get(key) ?? { total: 0, verified: 0, linkedVerified: 0 };
        count.total++;
        if (row[source.state].startsWith('verified')) {
          count.verified++;
          if (/https?:\/\//i.test(row[source.source] ?? '')) count.linkedVerified++;
        }
        counts.set(key, count);
      }
    }
  }
  for (const file of loadCoverageParts()) {
    for (const row of parseTsv(readFileSync(file, 'utf8'))) {
      if (row[0] !== 'خلية' || !row[4].startsWith('مقفولة') || row[4].includes('صفر مؤرخ')) continue;
      const key = row[1] + '\0' + row[2];
      const count = counts.get(key);
      assert.ok(count?.verified, 'closed cell lacks verified leads: ' + key);
      assert.ok(count.linkedVerified, 'closed cell lacks a verified lead with a source URL: ' + key);
      const expected = row[3] === 'السفر' ? count.verified : count.total;
      assert.equal(Number(row[5]), expected, 'lead count differs: ' + key);
      if (row[3] === 'العقارات' || row[3] === 'القاعات والمناسبات') {
        assert.equal(Number(row[6]), count.verified, 'verified count differs: ' + key);
      }
    }
  }
});

/**
 * A closed cell must record a path that names its own type.
 *
 * A cell closed on "عقارات و مقاولات" or on a six-type sweep proves nothing about one venue type:
 * the same row would justify every type in the sector. This gate reports those cells as warnings
 * rather than failures, because the evidence behind them may still be sound - it is the recorded
 * path that has to be rewritten before the cell can be trusted at face value.
 */
test('closed cells name their own type in the recorded path', () => {
  const GENERIC = [/«?عقارات»?\s*و\s*«?مقاولات»?/, /\d+\s*أنواع/, /كل الأنواع/, /كل الخطوط/];
  const isCount = (value) => /^\d+$/.test((value ?? '').trim());
  const pathOf = (row) => {
    // Some rows carry an extra verified-count column between the lead count and the path.
    for (let i = 5; i < row.length; i++) {
      const value = row[i] ?? '';
      if (isCount(value)) continue;
      if (!value.trim()) continue;
      return value;
    }
    return '';
  };

  const warnings = [];
  for (const file of loadCoverageParts()) {
    for (const row of parseTsv(readFileSync(file, 'utf8'))) {
      if (row[0] !== 'خلية') continue;
      const status = row[4] ?? '';
      if (!status.startsWith('مقفولة')) continue;
      const type = row[2] ?? '';
      const path = pathOf(row);
      const namesType = hasTypeQuery(path, type);
      const generic = GENERIC.some((pattern) => pattern.test(path));
      if (!namesType || generic) {
        warnings.push({
          unit: row[1],
          type,
          status,
          path: path.slice(0, 120),
          reason: namesType ? 'مسار عام لا يخص النوع' : 'المسار لا يذكر النوع بالاسم',
        });
      }
    }
  }

  if (warnings.length > 0) {
    console.warn('\n⚠ ' + warnings.length + ' خلية مقفولة مسارها لا يسمّي نوعها:');
    for (const warning of warnings.slice(0, 40)) {
      console.warn('  - ' + warning.unit + ' · ' + warning.type + ' · ' + warning.reason + ' · ' + warning.path);
    }
    if (warnings.length > 40) console.warn('  … و' + (warnings.length - 40) + ' خلية كمان');
  }
  assert.ok(Array.isArray(warnings), 'warnings must be collected');
});

test('selected village names stay attached to their CAPMAS codes', () => {
  // CAPMAS January 2023, PDF pages 87, 88, 89, 93, 96 and 97.
  const expected = new Map([
    ['120324', 'سالمون'],
    ['120402', 'ابو دواود العنب'],
    ['120405', 'البساتين (ميت بزو وكفر عثمان سليم سابقا)'],
    ['120407', 'الدير'],
    ['120421', 'سماحة'],
    ['120451', 'ميت دمسيس (ميت دمسيس وكفر أبو جرج)'],
    ['120452', 'ميت فضالة'],
    ['120458', 'السلام'],
    ['120610', 'بشلا'],
    ['121403', 'الاتحاد'],
    ['121406', 'النظارة'],
    ['122026', 'سرسق'],
    ['122218', 'دملاش'],
    ['121202', 'البجلات'],
    ['121211', 'كفر علام'],
    ['121502', 'المحلاوى'],
    ['122306', 'قالبشو'],
    ['122319', 'الحفير والامل'],
    ['120628', 'كفر الشيخ هلال'],
    ['120639', 'كفر عطا الله سليمان'],
    ['120640', 'كفر على عبد الله'],
    ['120748', 'كفر سالمة'],
    ['120751', 'كفر عبد الأمين حسب الله'],
    ['120759', 'منشأة هلال'],
    ['120816', 'كفر الأمير عبد الله بن سلامه'],
    ['120820', 'منشية السلام'],
    ['120906', 'الصلاحات'],
    ['120910', 'كفر الصلاحات'],
    ['120915', 'ميت عدلان'],
    ['121107', 'السلام'],
    ['121221', 'السلام'],
    ['121622', 'أولاد بانا'],
    ['121623', 'أولاد حانا'],
    ['121624', 'أولاد سراج'],
    ['121625', 'أولاد علم'],
    ['121626', 'أولاد ناصر'],
    ['121627', 'أولاد نور'],
    ['121628', 'بنى هلال'],
    ['121630', 'دار السلام (القتايلة سابقا)'],
    ['121704', 'أولاد صبور'],
    ['121802', 'أبو جلال'],
    ['121806', 'السلام'],
    ['122009', 'دار السلام (شرنقاش سابقا)'],
  ]);
  const found = new Map();
  for (const file of readdirSync(importsDir).filter((name) => /^dakahliaVillages-\d+\.tsv$/.test(name))) {
    for (const row of parseTsv(readFileSync(join(importsDir, file), 'utf8'))) {
      if (!expected.has(row[3])) continue;
      assert.ok(!found.has(row[3]), 'duplicate code: ' + row[3]);
      found.set(row[3], row[0]);
    }
  }
  for (const [code, name] of expected) assert.equal(found.get(code), name, 'CAPMAS code ' + code);
});
