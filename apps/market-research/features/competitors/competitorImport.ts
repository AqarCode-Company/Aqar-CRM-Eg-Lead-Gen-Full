import { normalizeArabicText } from '@aqar/shared-utils';
import { LINK_COLUMN_SUFFIX } from './xlsxSheet';

/**
 * Import mapping for the competitor research workbook.
 *
 * The workbook is the source of truth for this module, and it is written for a person, not for a
 * machine: prices are prose, the services matrix is a grid of "نعم / لا / جزئي / غير معلن" with
 * evidence in brackets, and the same competitor is spelled differently on two tabs. Everything
 * here is pure so it can be tested against the real workbook rows without a database.
 *
 * Nothing is invented: a value the workbook does not state stays unknown, and the raw text is kept
 * beside any number parsed out of it.
 */

export type CompetitorImportField =
  | 'ignore'
  | 'name'
  | 'type'
  | 'city'
  | 'priceRaw'
  | 'pricingModel'
  | 'deliveryTime'
  | 'included'
  | 'onlinePayment'
  | 'customer'
  | 'strength'
  | 'weakness'
  | 'sourceUrl'
  | 'notes';

const HEADER_HINTS: Array<[RegExp, CompetitorImportField]> = [
  [/^#$/u, 'ignore'],
  [/منافس/u, 'name'],
  [/النوع/u, 'type'],
  [/المدينة|البلد/u, 'city'],
  [/السعر/u, 'priceRaw'],
  [/التسعير/u, 'pricingModel'],
  [/التسليم/u, 'deliveryTime'],
  [/بيشمله|يشمله/u, 'included'],
  [/الدفع/u, 'onlinePayment'],
  [/عميله|العميل/u, 'customer'],
  [/قوته|القوة/u, 'strength'],
  [/ضعفه|الضعف/u, 'weakness'],
  [/المصدر/u, 'sourceUrl'],
  [/ملاحظ/u, 'notes'],
];

export function suggestCompetitorColumnMapping(
  headers: string[],
): Record<string, CompetitorImportField> {
  const mapping: Record<string, CompetitorImportField> = {};
  for (const header of headers) {
    const field = HEADER_HINTS.find(([pattern]) => pattern.test(header))?.[1] ?? 'ignore';
    // The address behind a linked name or price is not that name or price; only a source is one.
    mapping[header] = header.endsWith(LINK_COLUMN_SUFFIX) && field !== 'sourceUrl' ? 'ignore' : field;
  }
  return mapping;
}

/** Same normalisation the CRM search uses, so two spellings of one competitor collapse. */
export function normalizeCompetitorName(name: string): string {
  return normalizeArabicText(name)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CURRENCY_HINTS: Array<[RegExp, string]> = [
  [/دولار|usd|\$/iu, 'USD'],
  [/يورو|eur|€/iu, 'EUR'],
  [/ج\.?\s?م|جنيه|egp/iu, 'EGP'],
];

const PERIOD_HINTS: Array<[RegExp, 'monthly' | 'yearly' | 'one_time' | 'per_booking']> = [
  [/شهري/iu, 'monthly'],
  [/سنوي/iu, 'yearly'],
  [/عمولة|لكل حجز|على الحجز/iu, 'per_booking'],
  [/دفعة واحدة|مرة واحدة|عند التسليم/iu, 'one_time'],
];

export interface ParsedPrice {
  amountMin: number | null;
  amountMax: number | null;
  currency: string | null;
  billingPeriod: 'monthly' | 'yearly' | 'one_time' | 'per_booking' | null;
  /** True when the workbook does not publish a price; the words are kept in rawText. */
  unpublished: boolean;
  rawText: string;
}

function toNumber(raw: string): number | null {
  const cleaned = raw.replace(/[,\s٬]/g, '');
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/**
 * Reads a published price out of prose such as "من 12,000 إلى 26,000 ج.م (250-550 دولار)".
 * Only an explicit range becomes a range: with one number, min equals max, and with none the
 * price stays unpublished rather than guessed.
 */
export function parsePublishedPrice(rawText: string | null | undefined): ParsedPrice {
  const text = (rawText ?? '').trim();
  const base: ParsedPrice = {
    amountMin: null,
    amountMax: null,
    currency: null,
    billingPeriod: null,
    unpublished: false,
    rawText: text,
  };
  if (!text) return { ...base, unpublished: true };
  if (/غير معلن|غير محدد|لا يوجد سعر/iu.test(text) && !/\d/.test(text)) {
    return { ...base, unpublished: true };
  }

  // The figure before a parenthetical is the primary price; the bracketed one is an alternative
  // currency quoted for comparison, so it must not decide the currency of the record.
  const primary = text.split('(')[0] ?? text;
  const currency =
    CURRENCY_HINTS.find(([pattern]) => pattern.test(primary))?.[1] ??
    CURRENCY_HINTS.find(([pattern]) => pattern.test(text))?.[1] ??
    null;
  // Commission pricing is the model even when the same sentence mentions a monthly subscription.
  const period =
    (/عمولة|لكل حجز|على الحجز/iu.test(text) ? 'per_booking' : null) ??
    PERIOD_HINTS.find(([pattern]) => pattern.test(text))?.[1] ??
    null;
  const numbers = [...primary.matchAll(/(\d[\d,٬]*(?:\.\d+)?)/g)]
    .map((match) => toNumber(match[1] ?? ''))
    .filter((value): value is number => value !== null && value > 0);

  if (!numbers.length) return { ...base, currency, billingPeriod: period, unpublished: true };

  const amountMin = Math.min(...numbers);
  const amountMax = Math.max(...numbers);
  return {
    amountMin,
    amountMax,
    currency,
    billingPeriod: period,
    unpublished: false,
    rawText: text,
  };
}

const PACKAGE_LABELS =
  /(Starter|Basic|Pro|Professional|Growth|Business|Enterprise|Premium|Plus|Free|الباقة الأساسية|الباقة المتقدمة|الباقة الاحترافية)/giu;

/**
 * The package a price belongs to, only where the sheet names one.
 *
 * "Starter 3,299 ج.م شهرياً (حتى 20 غرفة)، Professional 6,499 ج.م" is three packages in one cell,
 * so it has no single package name; the naming goes into the conditions verbatim instead. Naming
 * one of them would attach the whole price range to a package it does not describe.
 */
export function parsePackageName(rawText: string | null | undefined): {
  packageName: string | null;
  conditions: string | null;
} {
  const text = (rawText ?? '').trim();
  if (!text) return { packageName: null, conditions: null };
  const names = Array.from(new Set((text.match(PACKAGE_LABELS) ?? []).map((name) => name.trim())));
  if (names.length === 0) return { packageName: null, conditions: null };
  if (names.length === 1) return { packageName: names[0] ?? null, conditions: null };
  return { packageName: null, conditions: text };
}

/**
 * A mapped column that comes back empty on every row is a mapping bug, not a fact about the market.
 *
 * Returns the mapped fields whose column had no value in any row, so an import can refuse to call
 * itself complete while a whole column it claims to read is being dropped.
 */
export function findEmptyMappedFields(
  rows: Array<Record<string, string>>,
  mapping: Record<string, CompetitorImportField>,
): CompetitorImportField[] {
  const mapped = Array.from(
    new Set(Object.values(mapping).filter((field) => field !== 'ignore')),
  );
  return mapped.filter((field) =>
    rows.every((row) => {
      const header = Object.keys(mapping).find((key) => mapping[key] === field);
      return !header || !(row[header] ?? '').trim();
    }),
  );
}

export type CapabilityState = 'yes' | 'partial' | 'no' | 'unknown';

export interface CapabilityCell {
  state: CapabilityState;
  /** The evidence in brackets, verbatim, so the claim keeps its source wording. */
  note: string | null;
}

/** The matrix is not boolean: "عربون فقط" is partial, "غير معلن" is unknown, not "no". */
export function parseCapabilityCell(raw: string | null | undefined): CapabilityCell {
  const text = (raw ?? '').trim();
  if (!text) return { state: 'unknown', note: null };
  const noteMatch = text.match(/[（(]([^)）]+)[)）]/);
  const note = noteMatch?.[1]?.trim() ?? null;
  const head = text.replace(/[（(][^)）]*[)）]/g, '').trim();

  if (head.startsWith('نعم')) return { state: 'yes', note };
  if (head.startsWith('لا')) return { state: 'no', note };
  if (/جزئي/u.test(head)) return { state: 'partial', note };
  if (/عربون/u.test(head)) return { state: 'partial', note: note ?? head };
  if (/عبر مزود|حسب الاتفاق|حسب الطلب/u.test(head)) return { state: 'partial', note: note ?? head };
  if (/غير معلن|غير محدد|غير متاح/u.test(head)) return { state: 'unknown', note };
  return { state: 'unknown', note: head };
}

export interface ParsedCompetitorRow {
  displayName: string;
  nameAr: string | null;
  nameEn: string | null;
  normalizedName: string;
  competitorType: string;
  city: string | null;
  price: ParsedPrice;
  pricingModel: string | null;
  deliveryTime: string | null;
  included: string | null;
  onlinePayment: string | null;
  customerSegment: string | null;
  strength: string | null;
  weakness: string | null;
  sourceUrl: string | null;
  notes: string | null;
}

const TYPE_MAP: Array<[RegExp, string]> = [
  [/مستقل/u, 'freelancer'],
  [/وكيل عالمي|وكيل/u, 'reseller'],
  [/SaaS/iu, 'saas_local'],
  [/أجنبي|خليجية/iu, 'saas_foreign'],
  [/وكالة|شركة مصرية/iu, 'agency'],
];

/** The workbook's own words for the competitor type, mapped onto the module's vocabulary. */
export function mapCompetitorType(raw: string | null | undefined): string {
  const text = (raw ?? '').trim();
  if (!text) return 'other';
  if (/أجنبي|خليجية/iu.test(text)) return 'saas_foreign';
  for (const [pattern, value] of TYPE_MAP) {
    if (pattern.test(text)) return value;
  }
  return 'other';
}

function splitNames(raw: string): { displayName: string; nameAr: string | null; nameEn: string | null } {
  const text = raw.trim();
  const latin = text.match(/[A-Za-z][A-Za-z0-9 .&'-]*/g)?.join(' ').trim() ?? '';
  const arabic = text.match(/[\u0600-\u06FF][\u0600-\u06FF\s().]*/g)?.join(' ').trim() ?? '';
  const hasArabic = Boolean(arabic);
  const hasLatin = Boolean(latin);
  return {
    displayName: text,
    nameAr: hasArabic ? arabic.replace(/\s+/g, ' ').trim() : null,
    nameEn: hasLatin ? latin.replace(/\s+/g, ' ').trim() : null,
  };
}

/**
 * The first web address in the columns mapped to the source, and the words when there is none.
 *
 * A page title is not an address: stored as one it becomes a dead link and a source nobody can open.
 */
function readSource(cells: string[]): { url: string | null; words: string | null } {
  const url = cells.join(' ').match(/https?:\/\/[^\s|،]+/i)?.[0] ?? null;
  return { url, words: url ? null : cells.join(' ').trim() || null };
}

export interface AnalyzeResult {
  rows: ParsedCompetitorRow[];
  duplicates: Array<{ name: string; existing: string }>;
  errors: Array<{ row: number; code: 'missingName' }>;
}

/**
 * Turns mapped workbook rows into competitor records. A row whose name is already present (by
 * normalised name) is reported as a duplicate for review instead of being written twice.
 */
export function analyzeCompetitorRows(
  rows: Array<Record<string, string>>,
  mapping: Record<string, CompetitorImportField>,
  existingNames: string[] = [],
): AnalyzeResult {
  const fieldOf = (row: Record<string, string>, field: CompetitorImportField): string | null => {
    for (const [header, mapped] of Object.entries(mapping)) {
      if (mapped !== field) continue;
      const value = (row[header] ?? '').trim();
      if (value) return value;
    }
    return null;
  };

  const seen = new Map<string, string>();
  for (const name of existingNames) seen.set(normalizeCompetitorName(name), name);

  const result: AnalyzeResult = { rows: [], duplicates: [], errors: [] };

  rows.forEach((row, index) => {
    const rawName = fieldOf(row, 'name');
    if (!rawName) {
      result.errors.push({ row: index + 1, code: 'missingName' });
      return;
    }
    const normalized = normalizeCompetitorName(rawName);
    const existing = seen.get(normalized);
    if (existing) {
      result.duplicates.push({ name: rawName, existing });
      return;
    }
    seen.set(normalized, rawName);

    const names = splitNames(rawName);
    const source = readSource(
      Object.entries(mapping).flatMap(([header, field]) => (field === 'sourceUrl' ? [row[header] ?? ''] : [])),
    );
    result.rows.push({
      ...names,
      normalizedName: normalized,
      competitorType: mapCompetitorType(fieldOf(row, 'type')),
      city: fieldOf(row, 'city'),
      price: parsePublishedPrice(fieldOf(row, 'priceRaw')),
      pricingModel: fieldOf(row, 'pricingModel'),
      deliveryTime: fieldOf(row, 'deliveryTime'),
      included: fieldOf(row, 'included'),
      onlinePayment: fieldOf(row, 'onlinePayment'),
      customerSegment: fieldOf(row, 'customer'),
      strength: fieldOf(row, 'strength'),
      weakness: fieldOf(row, 'weakness'),
      sourceUrl: source.url,
      notes: [fieldOf(row, 'notes'), source.words].filter(Boolean).join(' — ') || null,
    });
  });

  return result;
}

export interface NameVariant {
  competitorsTab: string;
  servicesTab: string;
  reason: 'exact' | 'normalised' | 'prefix';
}

/**
 * Pairs the names used on two tabs. An exact match is silent; a normalised match is recorded but
 * safe; anything looser (one name is a prefix of the other) goes to the review queue, because
 * "Younex" and "Younex Solutions" are probably the same vendor and "Method" and "Method Digital"
 * might not be.
 */
export function matchNamesAcrossTabs(
  competitorsTab: string[],
  servicesTab: string[],
): { matched: NameVariant[]; reviewQueue: NameVariant[]; unmatchedCompetitors: string[] } {
  const matched: NameVariant[] = [];
  const reviewQueue: NameVariant[] = [];
  const unmatchedCompetitors: string[] = [];
  const remaining = [...servicesTab];

  for (const name of competitorsTab) {
    const normalized = normalizeCompetitorName(name);
    const exactIndex = remaining.findIndex((candidate) => candidate.trim() === name.trim());
    if (exactIndex >= 0) {
      matched.push({ competitorsTab: name, servicesTab: remaining[exactIndex] ?? '', reason: 'exact' });
      remaining.splice(exactIndex, 1);
      continue;
    }
    const normalisedIndex = remaining.findIndex(
      (candidate) => normalizeCompetitorName(candidate) === normalized,
    );
    if (normalisedIndex >= 0) {
      matched.push({
        competitorsTab: name,
        servicesTab: remaining[normalisedIndex] ?? '',
        reason: 'normalised',
      });
      remaining.splice(normalisedIndex, 1);
      continue;
    }
    const prefixIndex = remaining.findIndex((candidate) => {
      const other = normalizeCompetitorName(candidate);
      return other.startsWith(normalized) || normalized.startsWith(other);
    });
    if (prefixIndex >= 0) {
      reviewQueue.push({
        competitorsTab: name,
        servicesTab: remaining[prefixIndex] ?? '',
        reason: 'prefix',
      });
      remaining.splice(prefixIndex, 1);
      continue;
    }
    unmatchedCompetitors.push(name);
  }

  return { matched, reviewQueue, unmatchedCompetitors };
}
