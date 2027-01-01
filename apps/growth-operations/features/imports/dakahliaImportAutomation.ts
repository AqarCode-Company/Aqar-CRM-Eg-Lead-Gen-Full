/**
 * Dakahlia import automation helpers.
 *
 * Goal: make coverage → lead entry faster and less error-prone.
 * - Generate empty lead TSV templates that match the existing import column schema
 * - Generate prioritized Google Maps / search queries per open cell
 * - List open cells by sector or unit for operators
 *
 * Used by scripts/dakahlia-import-helper.mjs and can be imported later from ImportsView.
 */

export const DAKAHLIA_LEAD_HEADERS = [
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
] as const;

export type DakahliaLeadHeader = (typeof DAKAHLIA_LEAD_HEADERS)[number];

export const DAKAHLIA_SECTORS = {
  الإقامة: ['فندق', 'ريزورت', 'هوستل', 'جيست هاوس', 'شقق فندقية', 'شقق مفروشة'],
  السفر: ['وكالات سفر وسياحة', 'حج وعمرة', 'خدمات تأشيرات', 'تذاكر طيران', 'تأجير سيارات', 'سياحة دينية'],
  العقارات: ['مطور عقاري', 'وسيط/معرض عقاري', 'إدارة أملاك', 'تسويق عقاري', 'مقاولات'],
  'القاعات والمناسبات': ['قاعات أفراح', 'قاعات مؤتمرات', 'نوادي وبيتشات', 'عائمات ومراكب نيلية', 'مكتب بيع وحجز'],
} as const;

export type DakahliaSector = keyof typeof DAKAHLIA_SECTORS;

export interface CoverageCell {
  sector: string;
  unit: string;
  type: string;
  line: string;
  status: string;
  rowCount: number;
  verifiedCount: number;
  routes: string;
  date: string;
  source: string;
}

export interface CoverageUnit {
  name: string;
  kind: string;
  parent: string;
  officialCode: string;
  localUnits: string;
  villageCount: string;
  isCoverage: boolean;
  source: string;
}

export interface Village {
  name: string;
  kind: string;
  parent: string;
  officialCode: string;
}

function parseTsv(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0)
    .map((l) => l.split('\t'));
}

/**
 * Rows look like: خلية · الوحدة · النوع · الخط · الحالة · العدد · verified · المسارات · التاريخ · المصدر
 * The first column is the row marker (خلية / بيان), so the sector is the الخط column and the
 * banner, the header and the master summary row are skipped rather than parsed as cells.
 */
export function parseCoverageTsv(tsv: string): CoverageCell[] {
  const rows = parseTsv(tsv);
  if (rows.length < 2) return [];
  const out: CoverageCell[] = [];
  for (const r of rows) {
    if (r[0] !== 'خلية') continue;
    if (r.length < 5) continue;
    out.push({
      sector: r[3] ?? '',
      unit: r[1] ?? '',
      type: r[2] ?? '',
      line: r[3] ?? '',
      status: r[4] ?? '',
      rowCount: Number(r[5] || 0),
      verifiedCount: Number(r[6] || 0),
      routes: r[7] ?? '',
      date: r[8] ?? '',
      source: r[9] ?? '',
    });
  }
  return out;
}

export function parseUnitsTsv(tsv: string): CoverageUnit[] {
  const rows = parseTsv(tsv);
  if (rows.length < 2) return [];
  return rows.slice(1).map((r) => ({
    name: r[0] ?? '',
    kind: r[1] ?? '',
    parent: r[2] ?? '',
    officialCode: r[3] ?? '',
    localUnits: r[4] ?? '',
    villageCount: r[5] ?? '',
    isCoverage: (r[6] ?? '') === 'نعم',
    source: r[7] ?? '',
  }));
}

export function parseVillagesTsv(tsv: string): Village[] {
  const rows = parseTsv(tsv);
  if (rows.length < 2) return [];
  return rows.slice(1).map((r) => ({
    name: r[0] ?? '',
    kind: r[1] ?? '',
    parent: r[2] ?? '',
    officialCode: r[3] ?? '',
  }));
}

export function listOpenCells(cells: CoverageCell[], opts?: { sector?: string; unit?: string; type?: string }): CoverageCell[] {
  return cells.filter((c) => {
    if (c.status !== 'مفتوحة') return false;
    if (opts?.sector && c.sector !== opts.sector) return false;
    if (opts?.unit && c.unit !== opts.unit) return false;
    if (opts?.type && c.type !== opts.type) return false;
    return true;
  });
}

/** Empty lead row template ready for paste into ImportsView or a spreadsheet. */
export function emptyLeadRow(unit: string, type: string, extraNotes = ''): string {
  const cols = DAKAHLIA_LEAD_HEADERS.map((h) => {
    if (h === 'المنطقة/الحي') return unit;
    if (h === 'النوع') return type;
    if (h === 'حالة التوثيق') return 'candidate';
    if (h === 'ملاحظات') return extraNotes;
    return '—';
  });
  return cols.join('\t');
}

export function leadTemplateTsv(unit: string, type: string, blankRows = 5): string {
  const header = DAKAHLIA_LEAD_HEADERS.join('\t');
  const rows = Array.from({ length: blankRows }, () => emptyLeadRow(unit, type));
  return [header, ...rows].join('\n') + '\n';
}

/**
 * Prioritized search queries for one open cell.
 * Operators can copy-paste into Google / Maps.
 */
export function searchQueriesForCell(cell: CoverageCell, villages: Village[]): string[] {
  const unit = cell.unit;
  const type = cell.type;
  const relatedVillages = villages.filter((v) => v.parent === unit).slice(0, 8);

  const queries: string[] = [
    `${type} ${unit} الدقهلية`,
    `${type} ${unit} Dakahlia`,
    `"${type}" "${unit}" هاتف OR تليفون OR واتساب`,
    `site:booking.com ${unit} ${type}`,
    `site:yellowpages.com.eg ${type} ${unit}`,
  ];

  if (unit.includes('مدينة') || unit.includes('المنصورة') || unit.includes('جمصة') || unit.includes('طلخا')) {
    queries.unshift(`${type} ${unit.replace('مدينة ', '')} الدقهلية`);
  }

  for (const v of relatedVillages) {
    queries.push(`${type} ${v.name} ${unit}`);
  }

  return queries;
}

export function coverageSummary(cells: CoverageCell[]): {
  total: number;
  open: number;
  closed: number;
  bySector: Record<string, { total: number; open: number }>;
} {
  const bySector: Record<string, { total: number; open: number }> = {};
  let open = 0;
  for (const c of cells) {
    const s = bySector[c.sector] ?? { total: 0, open: 0 };
    s.total += 1;
    if (c.status === 'مفتوحة') {
      s.open += 1;
      open += 1;
    }
    bySector[c.sector] = s;
  }
  return { total: cells.length, open, closed: cells.length - open, bySector };
}

/** Markdown checklist of open cells for a sector (ready to drop into a ticket). */
export function openCellsChecklist(cells: CoverageCell[], sector: string): string {
  const open = listOpenCells(cells, { sector });
  const lines = [`# خلايا مفتوحة — ${sector} (${open.length})`, ''];
  const byUnit = new Map<string, CoverageCell[]>();
  for (const c of open) {
    const list = byUnit.get(c.unit) ?? [];
    list.push(c);
    byUnit.set(c.unit, list);
  }
  for (const [unit, list] of byUnit) {
    lines.push(`## ${unit}`);
    for (const c of list) {
      lines.push(`- [ ] ${c.type}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}
