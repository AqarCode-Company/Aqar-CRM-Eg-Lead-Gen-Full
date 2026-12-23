import { describe, expect, it } from 'vitest';
import {
  buildSearchText,
  buildSearchTokens,
  matchesNormalizedQuery,
  normalizeArabicText,
  normalizeDigits,
} from '../src/lib/normalization';
import { buildTelUrl, buildWhatsAppUrl, extractPhoneCandidates, normalizePhoneNumber } from '../src/lib/phone';
import { buildContactExportRows, sanitizeSpreadsheetCell } from '../src/lib/export-utils';
import { companySchema, opportunitySchema, quickAddSchema } from '../src/lib/validation';
import { parsePastedTableText, suggestColumnMapping } from '../src/services/importService';
import { CAIRO_HOSPITALITY_LEADS_TSV } from '../src/data/cairoHospitalityLeads';

import { filterCompaniesList, sortCompaniesList } from '../src/lib/company-query';
import { inferLocationHierarchy, resolveCompanyLocation } from '../src/lib/location';
import type { Company, Country, ReferenceDataBundle, Region } from '../src/types/crm';

describe('Arabic & Multilingual Normalization', () => {
  it('normalizes hamza, alef maqsura, ta marbuta, tashkeel, and tatweel', () => {
    expect(normalizeArabicText('الأُقْصُر')).toBe('الاقصر');
    expect(normalizeArabicText('إدارةُ المَبِيعاتِ — سَما')).toBe('اداره المبيعات سما');
    expect(normalizeArabicText('فندقية كبرى')).toBe('فندقيه كبري');
  });

  it('converts Arabic-Indic and Eastern Arabic-Indic digits to Latin digits', () => {
    expect(normalizeDigits('٠١٠٠١٢٣٤٥٦٧')).toBe('01001234567');
    expect(normalizeDigits('۰۵۰۱۲۳۴۵۶۷')).toBe('0501234567');
  });

  it('matches اقصر, الاقصر, and الأقصر identically via search tokens and query matcher', () => {
    const tokens = buildSearchTokens(['فندق النيل الأقصر']);
    expect(tokens).toContain('الاقصر');
    expect(tokens).toContain('اقصر');

    expect(matchesNormalizedQuery('فندق النيل الأقصر', 'اقصر')).toBe(true);
    expect(matchesNormalizedQuery('فندق النيل الأقصر', 'الاقصر')).toBe(true);
    expect(matchesNormalizedQuery('فندق النيل الأقصر', 'الأقصر')).toBe(true);
    expect(matchesNormalizedQuery('فندق النيل الأقصر', 'القاهرة')).toBe(false);
  });

  it('builds bounded non-empty search text', () => {
    expect(buildSearchText(['', null])).toBe('company');
    expect(buildSearchText(['فندق أسيوط', 'Assiut'])).toBe('فندق اسيوط assiut');
  });
});

describe('Phone Normalization & Deep Links', () => {
  it('normalizes Egyptian numbers including Arabic-Indic digits to E.164', () => {
    const res = normalizePhoneNumber('٠١٠٠ ١٢٣ ٤٥٦٧', '+20');
    expect(res.isValid).toBe(true);
    expect(res.e164).toBe('+201001234567');
  });

  it('normalizes Saudi numbers to E.164', () => {
    const res = normalizePhoneNumber('0501234567', '+966');
    expect(res.isValid).toBe(true);
    expect(res.e164).toBe('+966501234567');
  });

  it('preserves empty phone numbers without fabrication and warns on invalid strings', () => {
    const empty = normalizePhoneNumber('   ', '+20');
    expect(empty.e164).toBeNull();
    expect(empty.isValid).toBe(true);

    const invalid = normalizePhoneNumber('123', '+20');
    expect(invalid.isValid).toBe(false);
    expect(invalid.e164).toBeNull();
    expect(invalid.raw).toBe('123');
    expect(invalid.warning).toBeTruthy();
  });

  it('builds safe tel and WhatsApp URLs', () => {
    expect(buildTelUrl('+201001234567')).toBe('tel:+201001234567');
    expect(buildWhatsAppUrl('+201001234567')).toBe('https://wa.me/201001234567');
    expect(buildWhatsAppUrl(null)).toBeNull();
  });
});

describe('Validation Schemas', () => {
  it('requires at least one company name in Arabic or English', () => {
    const invalid = companySchema.safeParse({
      nameAr: '',
      nameEn: '',
      sectorId: 'sec_hotels',
      countryId: 'ctr_eg',
      websiteStatus: 'none',
    });
    expect(invalid.success).toBe(false);

    const valid = companySchema.safeParse({
      nameAr: 'فندق الواحة',
      sectorId: 'sec_hotels',
      countryId: 'ctr_eg',
      websiteStatus: 'ota_only',
    });
    expect(valid.success).toBe(true);
  });

  it('enforces lostReason when status is lost and deferredUntil when status is deferred', () => {
    const lostWithoutReason = opportunitySchema.safeParse({
      companyId: 'c1',
      companyName: 'Test Hotel',
      sectorId: 'sec_hotels',
      title: 'Website Deal',
      stageCode: 'lost',
      status: 'lost',
    });
    expect(lostWithoutReason.success).toBe(false);

    const deferredWithoutDate = opportunitySchema.safeParse({
      companyId: 'c1',
      companyName: 'Test Hotel',
      sectorId: 'sec_hotels',
      title: 'Website Deal',
      stageCode: 'deferred',
      status: 'deferred',
    });
    expect(deferredWithoutDate.success).toBe(false);

    const validDeferred = opportunitySchema.safeParse({
      companyId: 'c1',
      companyName: 'Test Hotel',
      sectorId: 'sec_hotels',
      title: 'Website Deal',
      stageCode: 'deferred',
      status: 'deferred',
      deferredUntil: new Date('2027-01-15T10:00:00Z'),
    });
    expect(validDeferred.success).toBe(true);
  });

  it('validates quickAddSchema required fields and optional demoUrl', () => {
    expect(
      quickAddSchema.safeParse({
        companyName: 'منتجع النخيل',
        sectorId: 'sec_hotels',
        countryId: 'ctr_eg',
        demoUrl: 'https://demo.aqarcode.com/nakheel',
      }).success,
    ).toBe(true);
  });
});

describe('Import Auto-Mapping & Spreadsheet Formula Injection Protection', () => {
  it('auto-maps bilingual Arabic and English column headers including demoUrl', () => {
    const mapping = suggestColumnMapping([
      'اسم الفندق',
      'Phone',
      'المحافظة',
      'عدد الغرف',
      'Website',
      'رابط الديمو',
    ]);
    expect(mapping['اسم الفندق']).toBe('nameAr');
    expect(mapping['Phone']).toBe('phone');
    expect(mapping['المحافظة']).toBe('regionLabel');
    expect(mapping['عدد الغرف']).toBe('roomCount');
    expect(mapping['Website']).toBe('website');
    expect(mapping['رابط الديمو']).toBe('demoUrl');
  });

  it('neutralizes CSV/Excel formula injection payloads', () => {
    expect(sanitizeSpreadsheetCell('=CMD|"/C calc"!A0')).toBe("'=CMD|\"/C calc\"!A0");
    expect(sanitizeSpreadsheetCell('+1+1')).toBe("'+1+1");
    expect(sanitizeSpreadsheetCell('-2+3')).toBe("'-2+3");
    expect(sanitizeSpreadsheetCell('@SUM(1,1)')).toBe("'@SUM(1,1)");
    expect(sanitizeSpreadsheetCell('فندق الأقصر')).toBe('فندق الأقصر');
  });

  it('builds sanitized contact CSV rows with resolved company names', () => {
    const rows = buildContactExportRows(
      [
        {
          id: 'ct_1',
          ownerId: 'u_1',
          companyId: 'comp_1',
          fullName: '=HYPERLINK("http://evil")',
          jobTitle: 'Director',
          phone: '01001234567',
          phoneE164: '+201001234567',
          email: null,
          hasWhatsapp: true,
          preferredLanguage: 'ar',
          isPrimary: true,
          notes: '+bad',
          isDeleted: false,
          createdAt: null,
          updatedAt: null,
        },
      ],
      new Map([['comp_1', 'فندق النيل']]),
      'en',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].Company).toBe('فندق النيل');
    expect(rows[0].Full_Name).toBe("'=HYPERLINK(\"http://evil\")");
    expect(rows[0].Notes).toBe("'+bad");
    expect(rows[0].WhatsApp).toBe('Yes');
  });

  it('extracts E.164 phone numbers and WhatsApp links from annotated mobile strings', () => {
    const res1 = extractPhoneCandidates('01024165914 (موبايل — واتساب محتمل)', '+20');
    expect(res1.primaryE164).toBe('+201024165914');
    expect(res1.hasWhatsapp).toBe(true);

    const res2 = extractPhoneCandidates('01001294658 · واتساب: https://wa.me/message/C6TT5B6NMEHAE1', '+20');
    expect(res2.primaryE164).toBe('+201001294658');
    expect(res2.hasWhatsapp).toBe(true);
    expect(res2.whatsappUrl).toBe('https://wa.me/message/C6TT5B6NMEHAE1');

    const res3 = extractPhoneCandidates('01015265611 (واتساب) · 01024265695', '+20');
    expect(res3.allE164).toEqual(['+201015265611', '+201024265695']);
  });

  it('parses the 78-row Cairo hospitality TSV dataset and maps all 14 Arabic/English headers cleanly', async () => {
    const parsed = await parsePastedTableText(`${CAIRO_HOSPITALITY_LEADS_TSV}\n\t\t\t\t\t\t\t\t\t\t\t\t\t+ knabe from need`);
    expect(parsed.headers).toHaveLength(14);
    expect(parsed.rows).toHaveLength(78);

    const mapping = suggestColumnMapping(parsed.headers);
    expect(mapping['الاسم']).toBe('nameAr');
    expect(mapping['المنطقة']).toBe('regionLabel');
    expect(mapping['النوع']).toBe('propertyType');
    expect(mapping['عدد الغرف']).toBe('roomCount');
    expect(mapping['التليفون']).toBe('phone');
    expect(mapping['موبايل / واتساب']).toBe('mobileWhatsapp');
    expect(mapping['العنوان']).toBe('address');
    expect(mapping['حالة الموقع']).toBe('websiteStatus');
    expect(mapping['OTA / منصات الحجز']).toBe('otaPlatforms');
    expect(mapping['التقييم (Google)']).toBe('googleRating');
    expect(mapping['عدد المراجعات']).toBe('reviewCount');
    expect(mapping['ملاحظات / الزاوية']).toBe('notes');
    expect(mapping['إيميل']).toBe('email');
    expect(mapping['المصدر']).toBe('sourceLabel');
  });
});

describe('Inner Location Resolution & Hierarchy', () => {
  const sampleRegions: Region[] = [
    { id: 'eg_gov_cairo', ownerId: 'u1', countryId: 'ctr_eg', parentId: null, level: 'governorate', nameAr: 'القاهرة', nameEn: 'Cairo', normalizedName: 'القاهره', isActive: true, createdAt: null, updatedAt: null },
    { id: 'eg_gov_giza', ownerId: 'u1', countryId: 'ctr_eg', parentId: null, level: 'governorate', nameAr: 'الجيزة', nameEn: 'Giza', normalizedName: 'الجيزه', isActive: true, createdAt: null, updatedAt: null },
    { id: 'eg_gov_sharqia', ownerId: 'u1', countryId: 'ctr_eg', parentId: null, level: 'governorate', nameAr: 'الشرقية', nameEn: 'Sharqia', normalizedName: 'الشرقيه', isActive: true, createdAt: null, updatedAt: null },
    { id: 'eg_city_abdeen', ownerId: 'u1', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'عابدين', nameEn: 'Abdeen', normalizedName: 'عابدين', isActive: true, createdAt: null, updatedAt: null },
    { id: 'eg_city_qasr_el_nil', ownerId: 'u1', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'قصر النيل', nameEn: 'Qasr El Nil', normalizedName: 'قصر النيل', isActive: true, createdAt: null, updatedAt: null },
    { id: 'eg_city_downtown', ownerId: 'u1', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'وسط البلد', nameEn: 'Downtown Cairo', normalizedName: 'وسط البلد', isActive: true, createdAt: null, updatedAt: null },
    { id: 'eg_city_badr', ownerId: 'u1', countryId: 'ctr_eg', parentId: 'eg_gov_cairo', level: 'city', nameAr: 'بدر', nameEn: 'Badr City', normalizedName: 'بدر', isActive: true, createdAt: null, updatedAt: null },
    { id: 'eg_city_pyramids', ownerId: 'u1', countryId: 'ctr_eg', parentId: 'eg_gov_giza', level: 'city', nameAr: 'الهرم / نزلة السمان', nameEn: 'Pyramids / Nazlet El Samman', normalizedName: 'الهرم نزله السمان', isActive: true, createdAt: null, updatedAt: null },
    { id: 'eg_city_dokki', ownerId: 'u1', countryId: 'ctr_eg', parentId: 'eg_gov_giza', level: 'city', nameAr: 'الدقي', nameEn: 'Dokki', normalizedName: 'الدقي', isActive: true, createdAt: null, updatedAt: null },
    { id: 'eg_city_10th_ramadan', ownerId: 'u1', countryId: 'ctr_eg', parentId: 'eg_gov_sharqia', level: 'city', nameAr: 'العاشر من رمضان', nameEn: '10th of Ramadan', normalizedName: 'العاشر من رمضان', isActive: true, createdAt: null, updatedAt: null },
  ];

  const sampleCountries: Country[] = [
    { id: 'ctr_eg', ownerId: 'u1', code: 'EG', nameAr: 'مصر', nameEn: 'Egypt', currency: 'EGP', callingCode: '+20', timezone: 'Africa/Cairo', isActive: true, createdAt: null, updatedAt: null },
  ];

  it('infers exact governorate and inner city from region labels and street addresses', () => {
    expect(
      inferLocationHierarchy(
        { countryId: 'ctr_eg', regionLabel: 'عابدين', address: '٨ جواد حسني، عابدين' },
        sampleRegions,
        (id) => id,
      ),
    ).toEqual({ governorateId: 'eg_gov_cairo', cityId: 'eg_city_abdeen', areaId: null });

    expect(
      inferLocationHierarchy(
        { countryId: 'ctr_eg', regionLabel: 'وسط البلد', address: '٤٥ شارع شامبليون' },
        sampleRegions,
        (id) => id,
      ),
    ).toEqual({ governorateId: 'eg_gov_cairo', cityId: 'eg_city_downtown', areaId: null });

    expect(
      inferLocationHierarchy(
        { countryId: 'ctr_eg', regionLabel: null, address: '٤٥ شارع شامبليون، قصر النيل' },
        sampleRegions,
        (id) => id,
      ),
    ).toEqual({ governorateId: 'eg_gov_cairo', cityId: 'eg_city_qasr_el_nil', areaId: null });

    expect(
      inferLocationHierarchy(
        { countryId: 'ctr_eg', regionLabel: 'نزلة السمان', address: 'الهرم' },
        sampleRegions,
        (id) => id,
      ),
    ).toEqual({ governorateId: 'eg_gov_giza', cityId: 'eg_city_pyramids', areaId: null });

    expect(
      inferLocationHierarchy(
        { countryId: 'ctr_eg', regionLabel: 'الدقي' },
        sampleRegions,
        (id) => id,
      ),
    ).toEqual({ governorateId: 'eg_gov_giza', cityId: 'eg_city_dokki', areaId: null });

    expect(
      inferLocationHierarchy(
        { countryId: 'ctr_eg', regionLabel: 'مدينة بدر' },
        sampleRegions,
        (id) => id,
      ),
    ).toEqual({ governorateId: 'eg_gov_cairo', cityId: 'eg_city_badr', areaId: null });

    expect(
      inferLocationHierarchy(
        { countryId: 'ctr_eg', regionLabel: 'العاشر من رمضان' },
        sampleRegions,
        (id) => id,
      ),
    ).toEqual({ governorateId: 'eg_gov_sharqia', cityId: 'eg_city_10th_ramadan', areaId: null });
  });

  // Red Sea and North Coast, at the levels the seed regions actually declare: El Gouna, Sahl
  // Hasheesh and the North Coast are `area` rows under a city, not cities themselves.
  const coastalRegions: Region[] = [
    { id: 'eg_gov_red_sea', ownerId: 'u1', countryId: 'ctr_eg', parentId: null, level: 'governorate', nameAr: 'البحر الأحمر', nameEn: 'Red Sea', normalizedName: 'البحر الاحمر', isActive: true, createdAt: null, updatedAt: null },
    { id: 'eg_gov_matrouh', ownerId: 'u1', countryId: 'ctr_eg', parentId: null, level: 'governorate', nameAr: 'مطروح', nameEn: 'Matrouh', normalizedName: 'مطروح', isActive: true, createdAt: null, updatedAt: null },
    { id: 'eg_city_hurghada', ownerId: 'u1', countryId: 'ctr_eg', parentId: 'eg_gov_red_sea', level: 'city', nameAr: 'الغردقة', nameEn: 'Hurghada', normalizedName: 'الغردقه', isActive: true, createdAt: null, updatedAt: null },
    { id: 'eg_city_el_gouna', ownerId: 'u1', countryId: 'ctr_eg', parentId: 'eg_city_hurghada', level: 'area', nameAr: 'الجونة', nameEn: 'El Gouna', normalizedName: 'الجونه', isActive: true, createdAt: null, updatedAt: null },
    { id: 'eg_city_sahl_hasheesh', ownerId: 'u1', countryId: 'ctr_eg', parentId: 'eg_city_hurghada', level: 'area', nameAr: 'سهل حشيش', nameEn: 'Sahl Hasheesh', normalizedName: 'سهل حشيش', isActive: true, createdAt: null, updatedAt: null },
    { id: 'eg_city_alamein', ownerId: 'u1', countryId: 'ctr_eg', parentId: 'eg_gov_matrouh', level: 'city', nameAr: 'العلمين', nameEn: 'Alamein', normalizedName: 'العلمين', isActive: true, createdAt: null, updatedAt: null },
    { id: 'eg_city_north_coast', ownerId: 'u1', countryId: 'ctr_eg', parentId: 'eg_city_alamein', level: 'area', nameAr: 'الساحل الشمالي', nameEn: 'North Coast', normalizedName: 'الساحل الشمالي', isActive: true, createdAt: null, updatedAt: null },
  ];

  it('places an area-level seed row in areaId and its city in cityId, not the other way round', () => {
    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', regionLabel: 'الجونة' }, coastalRegions, (id) => id),
    ).toEqual({ governorateId: 'eg_gov_red_sea', cityId: 'eg_city_hurghada', areaId: 'eg_city_el_gouna' });

    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', regionLabel: 'سهل حشيش' }, coastalRegions, (id) => id),
    ).toEqual({ governorateId: 'eg_gov_red_sea', cityId: 'eg_city_hurghada', areaId: 'eg_city_sahl_hasheesh' });

    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', regionLabel: 'الساحل الشمالي' }, coastalRegions, (id) => id),
    ).toEqual({ governorateId: 'eg_gov_matrouh', cityId: 'eg_city_alamein', areaId: 'eg_city_north_coast' });
  });

  it('keeps the city a caller selected when the label names another governorate', () => {
    // The form can save a city without its governorate, so inference has to resolve the ids it was
    // given before it reads the label, or a North Coast label replaces a selected Hurghada with
    // Alamein and the company is filed under the wrong city.
    expect(
      inferLocationHierarchy(
        { countryId: 'ctr_eg', cityId: 'eg_city_hurghada', regionLabel: 'الساحل الشمالي' },
        coastalRegions,
        (id) => id,
      ),
    ).toEqual({ governorateId: 'eg_gov_red_sea', cityId: 'eg_city_hurghada', areaId: null });
  });

  it('never writes a city id into governorateId when the region list is the only match', () => {
    // No keyword rule names this area, so the region list answers: its parent is a city, and the
    // governorate is the parent of that city. The old return put the city in governorateId.
    const regions: Region[] = [
      ...coastalRegions,
      { id: 'eg_area_shaab_saad', ownerId: 'u1', countryId: 'ctr_eg', parentId: 'eg_city_hurghada', level: 'area', nameAr: 'شعاب سعد', nameEn: 'Shaab Saad', normalizedName: 'شعاب سعد', isActive: true, createdAt: null, updatedAt: null },
    ];

    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', regionLabel: 'شعاب سعد' }, regions, (id) => id),
    ).toEqual({ governorateId: 'eg_gov_red_sea', cityId: 'eg_city_hurghada', areaId: 'eg_area_shaab_saad' });
  });

  it('reads a stored row at the level it actually has when the column disagrees', () => {
    // Rows written before the rules were fixed hold an area in city_id and a city in
    // governorate_id. Display and the next edit resolve them at their real level.
    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', cityId: 'eg_city_el_gouna' }, coastalRegions, (id) => id),
    ).toEqual({ governorateId: 'eg_gov_red_sea', cityId: 'eg_city_hurghada', areaId: 'eg_city_el_gouna' });

    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', governorateId: 'eg_city_hurghada' }, coastalRegions, (id) => id),
    ).toEqual({ governorateId: 'eg_gov_red_sea', cityId: 'eg_city_hurghada', areaId: null });
  });

  it('takes the hierarchy from the area row the workspace actually has', () => {
    // The two live workspaces hold their areas directly under a governorate; the code seed puts
    // these three under a city. The parent row decides, so both shapes store a triple their own
    // rows agree with, and neither stores a city the area does not hang off.
    const governorateParented: Region[] = coastalRegions.map((region) =>
      region.id === 'eg_city_el_gouna' || region.id === 'eg_city_sahl_hasheesh'
        ? { ...region, parentId: 'eg_gov_red_sea' }
        : region.id === 'eg_city_north_coast'
          ? { ...region, parentId: 'eg_gov_matrouh' }
          : region,
    );

    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', regionLabel: 'الجونة' }, governorateParented, (id) => id),
    ).toEqual({ governorateId: 'eg_gov_red_sea', cityId: null, areaId: 'eg_city_el_gouna' });

    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', regionLabel: 'الساحل الشمالي' }, governorateParented, (id) => id),
    ).toEqual({ governorateId: 'eg_gov_matrouh', cityId: null, areaId: 'eg_city_north_coast' });

    // The seeded shape still yields the city the area hangs off.
    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', regionLabel: 'الجونة' }, coastalRegions, (id) => id),
    ).toEqual({ governorateId: 'eg_gov_red_sea', cityId: 'eg_city_hurghada', areaId: 'eg_city_el_gouna' });
  });

  it('stops walking a parent chain that leads back to itself', () => {
    // `regions.parent_id` has no foreign key and no check on the chain, so a bad import or a manual
    // edit can make two rows each other's parent. The walk must terminate and answer, not hang the
    // tab that renders the company list.
    const cyclic: Region[] = [
      ...coastalRegions,
      { id: 'eg_gov_cycle_a', ownerId: 'u1', countryId: 'ctr_eg', parentId: 'eg_gov_cycle_b', level: 'governorate', nameAr: 'دورة أ', nameEn: 'Cycle A', normalizedName: 'دوره ا', isActive: true, createdAt: null, updatedAt: null },
      { id: 'eg_gov_cycle_b', ownerId: 'u1', countryId: 'ctr_eg', parentId: 'eg_gov_cycle_a', level: 'governorate', nameAr: 'دورة ب', nameEn: 'Cycle B', normalizedName: 'دوره ب', isActive: true, createdAt: null, updatedAt: null },
      { id: 'eg_area_cycle', ownerId: 'u1', countryId: 'ctr_eg', parentId: 'eg_area_cycle', level: 'area', nameAr: 'منطقة دائرية', nameEn: 'Self Area', normalizedName: 'منطقه دائريه', isActive: true, createdAt: null, updatedAt: null },
    ];

    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', areaId: 'eg_area_cycle' }, cyclic, (id) => id),
    ).toEqual({ governorateId: null, cityId: null, areaId: 'eg_area_cycle' });

    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', cityId: 'eg_gov_cycle_a' }, cyclic, (id) => id),
    ).toEqual({ governorateId: null, cityId: null, areaId: null });
  });

  it('prefers the more specific rule when two rules match the same text', () => {
    // "مراسي، العلمين" names the North Coast area and the Alamein city. The area is the right answer
    // even though العلمين is the longer keyword.
    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', regionLabel: 'مراسي، العلمين' }, coastalRegions, (id) => id),
    ).toEqual({ governorateId: 'eg_gov_matrouh', cityId: 'eg_city_alamein', areaId: 'eg_city_north_coast' });
  });

  it('resolves legacy un-migrated records with cityId: null into inner district display and filters', () => {
    const resolved = resolveCompanyLocation(
      {
        countryId: 'ctr_eg',
        governorateId: 'eg_gov_cairo',
        cityId: null,
        areaId: null,
        regionLabel: 'عابدين',
        address: '٨ جواد حسني، عابدين',
      },
      { countries: sampleCountries, regions: sampleRegions },
      'ar',
    );

    expect(resolved.governorateId).toBe('eg_gov_cairo');
    expect(resolved.cityId).toBe('eg_city_abdeen');
    expect(resolved.hierarchyLabel).toBe('القاهرة · عابدين');
    expect(resolved.fullLabel).toBe('مصر · القاهرة · عابدين');
    expect(resolved.dashboardBucket).toBe('القاهرة · عابدين');
    expect(resolved.dashboardFilter).toEqual({
      governorateId: 'eg_gov_cairo',
      cityId: 'eg_city_abdeen',
    });
  });

  it('filters by demoFilter and multi-field search and sorts roomCount with nulls last', () => {
    const emptyRefs: ReferenceDataBundle = {
      sectors: [
        { id: 'sec_hotels', ownerId: 'u1', code: 'hotels', nameAr: 'فنادق', nameEn: 'Hotels', sortOrder: 1, isActive: true, createdAt: null, updatedAt: null },
      ],
      countries: sampleCountries,
      regions: sampleRegions,
      pipelineStages: [
        { id: 'st_1', ownerId: 'u1', sectorId: 'sec_hotels', code: 'new', nameAr: 'جديد', nameEn: 'New', position: 1, outcomeType: 'open', createdAt: null, updatedAt: null },
        { id: 'st_2', ownerId: 'u1', sectorId: 'sec_hotels', code: 'proposal_demo', nameAr: 'عرض ديمو', nameEn: 'Demo', position: 4, outcomeType: 'open', createdAt: null, updatedAt: null },
      ],
      sources: [],
      tags: [],
    };

    const makeCompany = (partial: Partial<Company>): Company => ({
      id: 'c1',
      ownerId: 'u1',
      isDemo: false,
      nameAr: 'فندق أ',
      nameEn: 'Hotel A',
      normalizedName: 'فندق ا',
      sectorId: 'sec_hotels',
      countryId: 'ctr_eg',
      governorateId: 'eg_gov_cairo',
      cityId: 'eg_city_downtown',
      areaId: null,
      regionLabel: 'وسط البلد',
      propertyType: 'فندق',
      roomCount: null,
      address: null,
      phone: null,
      phoneE164: null,
      email: null,
      website: null,
      demoUrl: null,
      websiteStatus: 'none',
      sourceId: null,
      tagIds: [],
      currentStageCode: 'new',
      lastContactAt: null,
      nextAction: null,
      nextActionDueAt: null,
      notes: null,
      searchTokens: [],
      searchText: 'فندق ا',
      importBatchId: null,
      isDeleted: false,
      deletedAt: null,
      createdAt: null,
      updatedAt: null,
      ...partial,
    });

    const list: Company[] = [
      makeCompany({ id: 'c1', nameAr: 'مونتانا', roomCount: 40, demoUrl: 'https://demo.aqarcode.com/montana' }),
      makeCompany({ id: 'c2', nameAr: 'إيطاليا', roomCount: null, demoUrl: null, email: 'italia@test.com' }),
      makeCompany({ id: 'c3', nameAr: 'ميدتاون', roomCount: 18, demoUrl: 'https://demo.aqarcode.com/midtown' }),
    ];

    expect(filterCompaniesList(list, { demoFilter: 'with_demo' }, emptyRefs).map((c) => c.id)).toEqual(['c1', 'c3']);
    expect(filterCompaniesList(list, { demoFilter: 'without_demo' }, emptyRefs).map((c) => c.id)).toEqual(['c2']);
    expect(filterCompaniesList(list, { search: 'italia@test' }, emptyRefs).map((c) => c.id)).toEqual(['c2']);
    expect(filterCompaniesList(list, { search: 'demo.aqarcode.com/midtown' }, emptyRefs).map((c) => c.id)).toEqual(['c3']);

    const sortedRoomsAsc = sortCompaniesList(list, 'roomCount', 'asc', emptyRefs, 'ar').map((c) => c.id);
    expect(sortedRoomsAsc).toEqual(['c3', 'c1', 'c2']);
  });
});


describe('Location rule specificity and parent cycles', () => {
  it('prefers a specific city match over a longer containing governorate keyword', () => {
    expect(
      inferLocationHierarchy({ countryId: 'ws_ctr_eg', regionLabel: 'بدر، القاهرة' }, [], (id) => `ws_${id}`),
    ).toEqual({ governorateId: 'ws_eg_gov_cairo', cityId: 'ws_eg_city_badr', areaId: null });

    expect(
      inferLocationHierarchy({ countryId: 'ws_ctr_eg', regionLabel: 'الدقي، الجيزة' }, [], (id) => `ws_${id}`),
    ).toEqual({ governorateId: 'ws_eg_gov_giza', cityId: 'ws_eg_city_dokki', areaId: null });
  });

  it('terminates when region rows contain a parent cycle', () => {
    const base: Region = {
      id: 'cyc_a', ownerId: 'u1', countryId: 'ctr_eg', parentId: 'cyc_b', level: 'city',
      nameAr: 'أ', nameEn: 'A', normalizedName: 'ا', isActive: true, createdAt: null, updatedAt: null,
    };
    const cyclic: Region[] = [base, { ...base, id: 'cyc_b', parentId: 'cyc_a' }];

    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', cityId: 'cyc_a' }, cyclic, (id) => id),
    ).toEqual({ governorateId: null, cityId: 'cyc_a', areaId: null });
  });
});
