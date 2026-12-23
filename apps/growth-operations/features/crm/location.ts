import { normalizeArabicText } from '@aqar/shared-utils';
import type { Company, CompanyFilterParams, ReferenceDataBundle, Region } from './types';

export interface InferredLocation {
  governorateId: string | null;
  cityId: string | null;
  areaId: string | null;
}

export interface ResolvedCompanyLocation {
  countryName: string | null;
  governorateId: string | null;
  governorateName: string | null;
  cityId: string | null;
  cityName: string | null;
  areaId: string | null;
  areaName: string | null;
  rawLabel: string | null;
  hierarchyLabel: string;
  fullLabel: string;
  dashboardBucket: string;
  dashboardFilter: CompanyFilterParams;
}

interface LocationKeywordRule {
  governorateId: string;
  cityId: string | null;
  areaId?: string | null;
  keywords: string[];
}

// Ordered from most-specific inner districts/neighborhoods to broader cities & governorates
const EGYPT_LOCATION_RULES: LocationKeywordRule[] = [
  // Cairo - Inner Districts & Neighborhoods
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_abdeen',
    keywords: ['عابدين', 'abdeen', 'جواد حسني', 'gawad hosny', 'الجمهوريه', 'عدلي', 'قصر عابدين', 'ساحة عابدين'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_talaat_harb',
    keywords: ['طلعت حرب', 'talaat harb', 'ميدان طلعت حرب', 'شريف باشا'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_qasr_el_nil',
    keywords: ['قصر النيل', 'qasr el nil', 'kasr el nil', 'شامبليون', 'champollion', 'ميدان التحرير', 'التحرير', 'tahrir', 'التحرير'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_bab_el_louk',
    keywords: ['باب اللوق', 'bab el louk', 'باب اللوء', 'الفلكي', 'falaki', 'مظلوم', 'البستان'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_garden_city',
    keywords: ['جاردن سيتي', 'garden city', 'قصر الدوباره', 'kasr el dubara', 'سيمون بوليفار'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_azbakeya',
    keywords: ['الازبكيه', 'azbakeya', 'العتبه', 'ataba', 'عماد الدين', 'emad el din', 'الالفي', 'alfy', 'عرابي'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_ramses',
    keywords: ['رمسيس', 'ramses', 'غمره', 'الفجاله'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_downtown',
    keywords: ['وسط البلد', 'downtown', 'القاهره الخديويه', '26 يوليو', 'هدى شعراوي', 'هدي شعراوي', 'محمود بسيوني', 'صبري ابو علم', 'شريف', 'قصر الشوق'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_zamalek',
    keywords: ['الزمالك', 'zamalek', 'الجزيره', 'gezira', 'ابو الفدا', '26 يوليو الزمالك', 'حسن صبري'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_bulaq',
    keywords: ['بولاق', 'bulaq', 'boulaq', 'ماسبيرو', 'كورنيش النيل بولاق', 'نايل سيتي'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_manial',
    keywords: ['المنيل', 'منيل الروضه', 'الروضه', 'manial', 'roda'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_old_cairo',
    keywords: ['مصر القديمه', 'old cairo', 'الفسطاط', 'fustat', 'المنيل القديم', 'سيدنا الحسين', 'الازهر', 'خان الخليلي', 'الحسين', 'القلعه', 'باب الشعريه'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_maadi',
    keywords: ['المعادي', 'maadi', 'زهراء المعادي', 'دجله المعادي', 'كورنيش المعادي'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_new_cairo',
    keywords: ['القاهره الجديده', 'new cairo', 'التجمع', 'التجمع الخامس', 'التجمع الاول', 'الرحاب', 'مدينتي'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_nasr_city',
    keywords: ['مدينه نصر', 'nasr city', 'عباس العقاد', 'مكرم عبيد', 'الطيران'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_heliopolis',
    keywords: ['مصر الجديده', 'heliopolis', 'هليوبوليس', 'الكوربه', 'الماظه', 'روكسي', 'شيراتون المطار', 'النزهه', 'المطار'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_shorouk',
    keywords: ['الشروق', 'shorouk', 'el shorouk', 'مدينه الشروق'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: 'eg_city_badr',
    keywords: ['بدر', 'badr', 'مدينه بدر'],
  },

  // Giza - Inner Cities & Districts
  {
    governorateId: 'eg_gov_giza',
    cityId: 'eg_city_pyramids',
    keywords: ['الهرم', 'نزله السمان', 'الاهرام', 'الاهرامات', 'pyramids', 'nazlet', 'haram', 'كفر الجبل', 'ابو الهول', 'حدائق الاهرام', 'المريوطيه'],
  },
  {
    governorateId: 'eg_gov_giza',
    cityId: 'eg_city_dokki',
    keywords: ['الدقي', 'dokki', 'المساحه', 'البحوث', 'ميدان الجلاء'],
  },
  {
    governorateId: 'eg_gov_giza',
    cityId: 'eg_city_mohandessin',
    keywords: ['المهندسين', 'mohandessin', 'mohandiseen', 'جامعة الدول', 'جامعه الدول', 'لبنان', 'سوريا', 'البحوث'],
  },
  {
    governorateId: 'eg_gov_giza',
    cityId: 'eg_city_agouza',
    keywords: ['العجوزه', 'agouza', 'النيل العجوزه'],
  },
  {
    governorateId: 'eg_gov_giza',
    cityId: 'eg_city_october',
    keywords: ['6 اكتوبر', 'السادس من اكتوبر', 'اكتوبر', 'october', '6th of october'],
  },
  {
    governorateId: 'eg_gov_giza',
    cityId: 'eg_city_sheikh_zayed',
    keywords: ['الشيخ زايد', 'sheikh zayed', 'زايد'],
  },

  // Sharqia
  {
    governorateId: 'eg_gov_sharqia',
    cityId: 'eg_city_10th_ramadan',
    keywords: ['العاشر من رمضان', 'العاشر', '10th of ramadan', 'ramadan city'],
  },

  // Red Sea & Sinai & North Coast & Alexandria & Upper Egypt
  {
    governorateId: 'eg_gov_red_sea',
    cityId: 'eg_city_hurghada',
    areaId: 'eg_city_el_gouna',
    keywords: ['الجونه', 'gouna', 'el gouna'],
  },
  {
    governorateId: 'eg_gov_red_sea',
    cityId: 'eg_city_hurghada',
    areaId: 'eg_city_sahl_hasheesh',
    keywords: ['سهل حشيش', 'sahl hasheesh'],
  },
  {
    governorateId: 'eg_gov_red_sea',
    cityId: 'eg_city_hurghada',
    keywords: ['الغردقه', 'hurghada'],
  },
  {
    governorateId: 'eg_gov_red_sea',
    cityId: 'eg_city_marsa_alam',
    keywords: ['مرسي علم', 'marsa alam'],
  },
  {
    governorateId: 'eg_gov_south_sinai',
    cityId: 'eg_city_sharm',
    keywords: ['شرم الشيخ', 'sharm el sheikh', 'sharm'],
  },
  {
    governorateId: 'eg_gov_south_sinai',
    cityId: 'eg_city_dahab',
    keywords: ['دهب', 'dahab'],
  },
  {
    governorateId: 'eg_gov_matrouh',
    cityId: 'eg_city_alamein',
    keywords: ['العلمين', 'alamein'],
  },
  {
    governorateId: 'eg_gov_matrouh',
    cityId: 'eg_city_north_coast',
    keywords: ['الساحل الشمالي', 'north coast', 'سيدي عبد الرحمن', 'مراسي'],
  },
  {
    governorateId: 'eg_gov_giza',
    cityId: null,
    keywords: ['الجيزه', 'giza'],
  },
  {
    governorateId: 'eg_gov_cairo',
    cityId: null,
    keywords: ['القاهره', 'cairo'],
  },
  {
    governorateId: 'eg_gov_alexandria',
    cityId: null,
    keywords: ['الاسكندريه', 'alexandria'],
  },
  {
    governorateId: 'eg_gov_luxor',
    cityId: null,
    keywords: ['الاقصر', 'luxor'],
  },
  {
    governorateId: 'eg_gov_aswan',
    cityId: null,
    keywords: ['اسوان', 'aswan'],
  },
];

function matchRegionByKeywords(
  countryId: string,
  text: string,
  regions: Region[],
  qualify: (id: string) => string,
): InferredLocation | null {
  const norm = normalizeArabicText(text);
  if (!norm) return null;

  // Seed countries are workspace-qualified (`<workspace>_ctr_eg`), so the gate matches the suffix
  // rather than the bare constant. The rule ids below are constants too, and are qualified on the
  // way out for the same reason: a bare `eg_gov_cairo` matches no seeded region row.
  // The longest matching keyword wins, so "قصر النيل" beats "النيل" whatever order the rules sit in.
  if (countryId === 'ctr_eg' || countryId.endsWith('_ctr_eg')) {
    let match: { rule: LocationKeywordRule; length: number } | null = null;
    for (const rule of EGYPT_LOCATION_RULES) {
      for (const kw of rule.keywords) {
        const normKw = normalizeArabicText(kw);
        if (normKw && norm.includes(normKw) && (!match || normKw.length > match.length)) {
          match = { rule, length: normKw.length };
        }
      }
    }
    if (match) {
      return {
        governorateId: qualify(match.rule.governorateId),
        cityId: match.rule.cityId ? qualify(match.rule.cityId) : null,
        areaId: match.rule.areaId ? qualify(match.rule.areaId) : null,
      };
    }
  }

  // Fallback: match against workspace region records (cities/areas first, then governorates)
  const countryRegions = regions
    .filter((r) => r.countryId === countryId)
    .sort((a, b) => {
      const levelWeight = (lvl: Region['level']) => (lvl === 'area' ? 3 : lvl === 'city' ? 2 : 1);
      const diff = levelWeight(b.level) - levelWeight(a.level);
      if (diff !== 0) return diff;
      return b.nameAr.length - a.nameAr.length;
    });

  for (const reg of countryRegions) {
    const ar = normalizeArabicText(reg.nameAr);
    const en = normalizeArabicText(reg.nameEn);
    if ((ar && norm.includes(ar)) || (en && norm.includes(en))) {
      if (reg.level === 'governorate') {
        return { governorateId: reg.id, cityId: null, areaId: null };
      }
      if (reg.level === 'city') {
        return { governorateId: reg.parentId ?? null, cityId: reg.id, areaId: null };
      }
      const parentCity = reg.parentId ? regions.find((candidate) => candidate.id === reg.parentId) : undefined;
      return {
        governorateId: parentCity?.parentId ?? null,
        cityId: parentCity?.id ?? null,
        areaId: reg.id,
      };
    }
  }

  return null;
}

/**
 * The qualifier for a workspace's seed region ids, derived from the country id in hand.
 *
 * Seed rows are stored as `<workspace_id>_<seed_id>`, so the prefix a bare rule id needs is the
 * country id without its own `ctr_*` suffix: `ws_ctr_eg` qualifies `eg_gov_cairo` to
 * `ws_eg_gov_cairo`, and a bare `ctr_eg` - the shape before migration 0039 - leaves it bare. Call
 * sites that already hold the owner id pass `seedDocumentId(ownerId, id)` instead; this exists for
 * the ones that only have the row they are resolving.
 */
export function qualifierForCountry(countryId: string | null | undefined): (id: string) => string {
  const index = countryId ? countryId.lastIndexOf('_ctr_') : -1;
  const prefix = index >= 0 && countryId ? countryId.slice(0, index + 1) : '';
  return (id: string) => `${prefix}${id}`;
}

export function inferLocationHierarchy(
  input: {
    countryId: string;
    governorateId?: string | null;
    cityId?: string | null;
    areaId?: string | null;
    regionLabel?: string | null;
    address?: string | null;
  },
  regions: Region[],
  qualify: (id: string) => string,
): InferredLocation {
  const regionById = new Map(regions.map((r) => [r.id, r]));

  let govId = input.governorateId && regionById.has(input.governorateId) ? input.governorateId : null;
  let cityId = input.cityId && regionById.has(input.cityId) ? input.cityId : null;
  let areaId = input.areaId && regionById.has(input.areaId) ? input.areaId : null;

  // Ensure parent governorate is linked if city/area is set
  if (!govId && cityId) {
    const cityObj = regionById.get(cityId);
    if (cityObj?.parentId && regionById.has(cityObj.parentId)) {
      govId = cityObj.parentId;
    }
  }
  if (areaId) {
    const areaObj = regionById.get(areaId);
    const parentCity = areaObj?.parentId ? regionById.get(areaObj.parentId) : undefined;
    if (!cityId && parentCity?.level === 'city') cityId = parentCity.id;
    if (!govId && parentCity?.parentId && regionById.has(parentCity.parentId)) {
      govId = parentCity.parentId;
    }
  }

  // If cityId or governorateId is missing, infer from regionLabel first, then address
  if (!cityId || !govId) {
    const fromLabel = input.regionLabel
      ? matchRegionByKeywords(input.countryId, input.regionLabel, regions, qualify)
      : null;
    const fromAddress = input.address
      ? matchRegionByKeywords(input.countryId, input.address, regions, qualify)
      : null;
    const best =
      fromLabel && fromLabel.cityId
        ? fromLabel
        : fromAddress && fromAddress.cityId
          ? fromAddress
          : fromLabel ?? fromAddress;

    if (best) {
      if (!govId && best.governorateId) {
        govId = best.governorateId;
      }
      // Only fill missing cityId when it belongs to the same governorate (or no gov was set)
      if (!cityId && best.cityId && (!govId || best.governorateId === govId)) {
        cityId = best.cityId;
      }
      if (!areaId && best.areaId && (!govId || best.governorateId === govId)) {
        areaId = best.areaId;
      }
    }
  }

  return {
    governorateId: govId,
    cityId,
    areaId,
  };
}

// Resolving a label walks the region list and the keyword rules, which is far too
// expensive to repeat for every row on every keystroke and every sort comparison. The
// company objects are stable between renders, so the result is cached against the object
// plus a signature of the fields it was derived from, which keeps an in-place edit from
// serving a stale label.
const companyLocationCache = new WeakMap<
  object,
  { sig: string; refs: unknown; locale: string; value: ResolvedCompanyLocation }
>();

export function resolveCompanyLocation(
  company: Pick<
    Company,
    'countryId' | 'governorateId' | 'cityId' | 'areaId' | 'regionLabel' | 'address'
  >,
  refs: Pick<ReferenceDataBundle, 'countries' | 'regions'>,
  locale: 'ar' | 'en',
): ResolvedCompanyLocation {
  const key = company as object;
  const sig = [
    company.countryId,
    company.governorateId ?? '',
    company.cityId ?? '',
    company.areaId ?? '',
    company.regionLabel ?? '',
    company.address ?? '',
  ].join('|');
  const cached = companyLocationCache.get(key);
  if (cached && cached.sig === sig && cached.refs === refs && cached.locale === locale) {
    return cached.value;
  }
  const value = computeCompanyLocation(company, refs, locale);
  companyLocationCache.set(key, { sig, refs, locale, value });
  return value;
}

function computeCompanyLocation(
  company: Pick<
    Company,
    'countryId' | 'governorateId' | 'cityId' | 'areaId' | 'regionLabel' | 'address'
  >,
  refs: Pick<ReferenceDataBundle, 'countries' | 'regions'>,
  locale: 'ar' | 'en',
): ResolvedCompanyLocation {
  const country = refs.countries.find((c) => c.id === company.countryId);
  const countryName = country ? (locale === 'ar' ? country.nameAr : country.nameEn) : null;

  const inferred = inferLocationHierarchy(company, refs.regions, qualifierForCountry(company.countryId));
  const gov = inferred.governorateId
    ? refs.regions.find((r) => r.id === inferred.governorateId)
    : undefined;
  const city = inferred.cityId ? refs.regions.find((r) => r.id === inferred.cityId) : undefined;
  const area = inferred.areaId ? refs.regions.find((r) => r.id === inferred.areaId) : undefined;

  const governorateName = gov ? (locale === 'ar' ? gov.nameAr : gov.nameEn) : null;
  const cityName = city ? (locale === 'ar' ? city.nameAr : city.nameEn) : null;
  const areaName = area ? (locale === 'ar' ? area.nameAr : area.nameEn) : null;

  const rawLabel = company.regionLabel?.trim() || null;

  const innerParts: string[] = [];
  if (governorateName) innerParts.push(governorateName);
  if (cityName && cityName !== governorateName) innerParts.push(cityName);
  if (areaName && areaName !== cityName && areaName !== governorateName) innerParts.push(areaName);

  // Include non-redundant rawLabel (for example if city wasn't in seed list)
  if (rawLabel) {
    const normRaw = normalizeArabicText(rawLabel);
    const alreadyCovered =
      (governorateName && normalizeArabicText(governorateName) === normRaw) ||
      (cityName && normalizeArabicText(cityName) === normRaw) ||
      (gov && normalizeArabicText(gov.nameAr) === normRaw) ||
      (city && normalizeArabicText(city.nameAr) === normRaw);
    if (!alreadyCovered && !cityName) {
      innerParts.push(rawLabel);
    }
  }

  const hierarchyLabel = innerParts.join(' · ') || rawLabel || '—';
  const fullLabel =
    [countryName, ...innerParts].filter(Boolean).join(' · ') ||
    countryName ||
    rawLabel ||
    '—';

  const dashboardBucket =
    governorateName && cityName
      ? `${governorateName} · ${cityName}`
      : governorateName && rawLabel && normalizeArabicText(rawLabel) !== normalizeArabicText(governorateName)
        ? `${governorateName} · ${rawLabel}`
        : governorateName || rawLabel || (locale === 'ar' ? 'غير محدد' : 'Unspecified');

  const dashboardFilter: CompanyFilterParams = {};
  if (inferred.governorateId) dashboardFilter.governorateId = inferred.governorateId;
  if (inferred.cityId) dashboardFilter.cityId = inferred.cityId;
  if (!inferred.governorateId && !inferred.cityId && rawLabel) {
    dashboardFilter.search = rawLabel;
  }

  return {
    countryName,
    governorateId: inferred.governorateId,
    governorateName,
    cityId: inferred.cityId,
    cityName,
    areaId: inferred.areaId,
    areaName,
    rawLabel,
    hierarchyLabel,
    fullLabel,
    dashboardBucket,
    dashboardFilter,
  };
}
