import { describe, expect, it } from 'vitest';
import {
  analyzeCompetitorRows,
  findEmptyMappedFields,
  mapCompetitorType,
  matchNamesAcrossTabs,
  normalizeCompetitorName,
  parseCapabilityCell,
  parsePackageName,
  parsePublishedPrice,
  suggestCompetitorColumnMapping,
} from './competitorImport';

/**
 * The cases here are taken from the real workbook, including the awkward cells, because those are
 * the ones that would silently produce a wrong number or a lost claim.
 */
describe('competitor column mapping', () => {
  it('maps the competitors tab headers', () => {
    const mapping = suggestCompetitorColumnMapping([
      '#',
      'المنافس',
      'النوع',
      'المدينة/البلد',
      'السعر المنشور',
      'نموذج التسعير',
      'مدة التسليم',
      'إيه اللي بيشمله فعلاً',
      'الدفع أونلاين',
      'مين عميله',
      'نقطة قوته',
      'نقطة ضعفه',
      'المصدر',
    ]);
    expect(mapping['#']).toBe('ignore');
    expect(mapping['المنافس']).toBe('name');
    expect(mapping['السعر المنشور']).toBe('priceRaw');
    expect(mapping['نقطة ضعفه']).toBe('weakness');
    expect(mapping['المصدر']).toBe('sourceUrl');
  });
});

describe('published price parsing', () => {
  it('reads an explicit range with thousands separators', () => {
    const price = parsePublishedPrice('من 12,000 إلى 26,000 ج.م (250-550 دولار)');
    expect(price.amountMin).toBe(12000);
    expect(price.amountMax).toBe(26000);
    expect(price.currency).toBe('EGP');
    expect(price.unpublished).toBe(false);
    expect(price.rawText).toContain('250-550');
  });

  it('reads a single figure as min and max of the same value', () => {
    const price = parsePublishedPrice('35,000 ج.م للموقع');
    expect(price.amountMin).toBe(35000);
    expect(price.amountMax).toBe(35000);
  });

  it('keeps an unpublished price as unknown rather than zero', () => {
    const price = parsePublishedPrice('غير معلن');
    expect(price.unpublished).toBe(true);
    expect(price.amountMin).toBeNull();
    expect(price.rawText).toBe('غير معلن');
  });

  it('records a monthly subscription', () => {
    const price = parsePublishedPrice('1,500 ج.م شهرياً، أو 5,000 ج.م لسنة');
    expect(price.billingPeriod).toBe('monthly');
    expect(price.amountMin).toBe(1500);
    expect(price.amountMax).toBe(5000);
  });

  it('records commission pricing as per booking', () => {
    const price = parsePublishedPrice('صفر إعداد وصفر اشتراك شهري؛ عمولة على كل حجز');
    expect(price.billingPeriod).toBe('per_booking');
  });

  it('detects a dollar price', () => {
    const price = parsePublishedPrice('من 2,000 دولار');
    expect(price.currency).toBe('USD');
    expect(price.amountMin).toBe(2000);
  });
});

describe('services matrix cells', () => {
  it('reads the four plain states', () => {
    expect(parseCapabilityCell('نعم').state).toBe('yes');
    expect(parseCapabilityCell('لا').state).toBe('no');
    expect(parseCapabilityCell('جزئي').state).toBe('partial');
    expect(parseCapabilityCell('غير معلن').state).toBe('unknown');
  });

  it('keeps the bracketed evidence as a note', () => {
    const cell = parseCapabilityCell('نعم (Paymob/Kashier)');
    expect(cell.state).toBe('yes');
    expect(cell.note).toBe('Paymob/Kashier');
  });

  it('treats a deposit-only answer as partial', () => {
    expect(parseCapabilityCell('عربون فقط').state).toBe('partial');
  });

  it('treats "لا (صفحة حجز)" as no with the reason kept', () => {
    const cell = parseCapabilityCell('لا (صفحة حجز)');
    expect(cell.state).toBe('no');
    expect(cell.note).toBe('صفحة حجز');
  });

  it('treats an empty cell as unknown, never as no', () => {
    expect(parseCapabilityCell('').state).toBe('unknown');
  });
});

describe('competitor type mapping', () => {
  it('maps the workbook wording onto the module vocabulary', () => {
    expect(mapCompetitorType('شركة مصرية')).toBe('agency');
    expect(mapCompetitorType('SaaS مصري')).toBe('saas_local');
    expect(mapCompetitorType('SaaS أجنبي يبيع لمصر')).toBe('saas_foreign');
    expect(mapCompetitorType('مطور مستقل')).toBe('freelancer');
    expect(mapCompetitorType('وكيل عالمي في مصر')).toBe('reseller');
    expect(mapCompetitorType('')).toBe('other');
  });
});

describe('names across the two tabs', () => {
  it('collapses spacing and punctuation', () => {
    expect(normalizeCompetitorName('  SITA Egypt (UNO من RateGain) ')).toBe(
      normalizeCompetitorName('SITA  Egypt  UNO من RateGain'),
    );
  });

  it('matches exact names silently', () => {
    const result = matchNamesAcrossTabs(['D-Eclare', 'Egypt Code'], ['D-Eclare', 'Egypt Code']);
    expect(result.matched).toHaveLength(2);
    expect(result.reviewQueue).toHaveLength(0);
  });

  it('sends a looser match to the review queue instead of merging it', () => {
    const result = matchNamesAcrossTabs(['Younex Solutions'], ['Younex']);
    expect(result.matched).toHaveLength(0);
    expect(result.reviewQueue).toEqual([
      { competitorsTab: 'Younex Solutions', servicesTab: 'Younex', reason: 'prefix' },
    ]);
  });

  it('reports a competitor the services tab does not mention', () => {
    const result = matchNamesAcrossTabs(['Method'], ['D-Eclare']);
    expect(result.unmatchedCompetitors).toEqual(['Method']);
  });
});

describe('row analysis', () => {
  const mapping = suggestCompetitorColumnMapping([
    'المنافس',
    'النوع',
    'السعر المنشور',
    'نقطة ضعفه',
    'المصدر',
  ]);

  const rows = [
    {
      المنافس: 'D-Eclare',
      النوع: 'شركة مصرية',
      'السعر المنشور': 'من 12,000 إلى 26,000 ج.م',
      'نقطة ضعفه': 'غير معلن',
      المصدر: 'https://d-eclare.com/services/hotel-website',
    },
    {
      المنافس: 'إيزي سايت (Ezisite)',
      النوع: 'SaaS مصري',
      'السعر المنشور': '349 ج.م شهرياً',
      'نقطة ضعفه': 'بدون لوحة تحكم',
      المصدر: 'https://ezisite.example',
    },
  ];

  it('splits Arabic and Latin names and keeps the display name', () => {
    const result = analyzeCompetitorRows(rows, mapping);
    expect(result.rows[0]?.displayName).toBe('D-Eclare');
    expect(result.rows[0]?.nameEn).toBe('D-Eclare');
    expect(result.rows[0]?.nameAr).toBeNull();
    expect(result.rows[1]?.nameAr).toContain('إيزي سايت');
    expect(result.rows[1]?.nameEn).toContain('Ezisite');
  });

  it('reports a row that repeats an existing competitor instead of writing it twice', () => {
    const result = analyzeCompetitorRows(rows, mapping, ['d eclare']);
    expect(result.duplicates).toEqual([{ name: 'D-Eclare', existing: 'd eclare' }]);
    expect(result.rows).toHaveLength(1);
  });

  it('reports a row with no name as an error with its row number', () => {
    const result = analyzeCompetitorRows([{ المنافس: '', النوع: 'شركة مصرية' }], mapping);
    expect(result.errors).toEqual([{ row: 1, code: 'missingName' }]);
  });

  it('keeps the source url and the weakness for every parsed row', () => {
    const result = analyzeCompetitorRows(rows, mapping);
    expect(result.rows[0]?.sourceUrl).toBe('https://d-eclare.com/services/hotel-website');
    expect(result.rows[1]?.weakness).toBe('بدون لوحة تحكم');
  });
});

describe('the source of a competitor', () => {
  const linked = suggestCompetitorColumnMapping(['المنافس', 'المنافس (رابط)', 'المصدر', 'المصدر (رابط)']);

  it('takes the address behind a titled link, never the page title', () => {
    const result = analyzeCompetitorRows(
      [{ المنافس: 'ألف', 'المنافس (رابط)': '', المصدر: 'صفحة الأسعار', 'المصدر (رابط)': 'https://a.example/pricing' }],
      linked,
    );
    expect(result.rows[0]).toMatchObject({ sourceUrl: 'https://a.example/pricing', notes: null });
  });

  it('keeps words that are not an address as a note', () => {
    const result = analyzeCompetitorRows([{ المنافس: 'ألف', المصدر: 'صفحة الأسعار' }], linked);
    expect(result.rows[0]).toMatchObject({ sourceUrl: null, notes: 'صفحة الأسعار' });
  });

  it('does not read the address behind a linked name as the name', () => {
    expect(linked['المنافس (رابط)']).toBe('ignore');
  });
});

describe('package names in a published price', () => {
  it('names the package when the cell names exactly one', () => {
    const result = parsePackageName('الباقة الأساسية 1,500 ج.م شهرياً');
    expect(result.packageName).toBe('الباقة الأساسية');
    expect(result.conditions).toBeNull();
  });

  it('refuses to attach a multi-package price to one of its packages', () => {
    const text = 'Starter 3,299 ج.م شهرياً (حتى 20 غرفة)، Professional 6,499 ج.م شهرياً، Enterprise بالاتفاق';
    const result = parsePackageName(text);
    expect(result.packageName).toBeNull();
    expect(result.conditions).toBe(text);
  });

  it('leaves a plain price without a package alone', () => {
    expect(parsePackageName('من 12,000 إلى 26,000 ج.م').packageName).toBeNull();
    expect(parsePackageName('').packageName).toBeNull();
  });
});

describe('mapped columns that carry nothing', () => {
  it('names a mapped column that is empty on every row', () => {
    const rows = [
      { المنافس: 'D-Eclare', النوع: 'وكالة', المدينة: '' },
      { المنافس: 'Diafa PMS', النوع: 'SaaS', المدينة: '' },
    ];
    const mapping = suggestCompetitorColumnMapping(['المنافس', 'النوع', 'المدينة']);
    expect(findEmptyMappedFields(rows, mapping)).toEqual(['city']);
  });

  it('says nothing when every mapped column carries a value somewhere', () => {
    const rows = [{ المنافس: 'D-Eclare', النوع: 'وكالة', المدينة: 'القاهرة' }];
    const mapping = suggestCompetitorColumnMapping(['المنافس', 'النوع', 'المدينة']);
    expect(findEmptyMappedFields(rows, mapping)).toEqual([]);
  });
});
