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
  /**
   * The city this label names. A rule for an `area` leaves it out: the area's parent row says which
   * city it hangs off, and that differs between the code seed and the workspaces that predate it.
   */
  cityId?: string | null;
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
  // El Gouna and Sahl Hasheesh are `area` rows under Hurghada in the seed regions, so they belong
  // in areaId: writing one into cityId puts an area where a city is expected, and leaves the area
  // empty, so the city filter shows a district and the area filter shows nothing.
  // A rule for an area carries no cityId. The same area is seeded two ways in this database - under
  // the city in the code seed, and directly under the governorate in workspaces that predate those
  // city rows - so the parent row, read in `reconcileWithRows`, is the only thing that can say which
  // city the area hangs off. A hardcoded city here would contradict half the workspaces.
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
  // North Coast is an `area` row under Alamein, for the same reason as El Gouna above.
  {
    governorateId: 'eg_gov_matrouh',
    cityId: 'eg_city_alamein',
    areaId: 'eg_city_north_coast',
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
  // The most specific rule wins (area, then city, then governorate), and within one specificity the
  // longest keyword wins. First match in list order is not good enough: "مراسي، العلمين" matches the
  // area rule on مراسي and the Alamein city rule on العلمين, and the area is the right answer.
  if (countryId === 'ctr_eg' || countryId.endsWith('_ctr_eg')) {
    const specificityOf = (rule: LocationKeywordRule) => (rule.areaId ? 3 : rule.cityId ? 2 : 1);
    let match: { rule: LocationKeywordRule; specificity: number; length: number } | null = null;
    for (const rule of EGYPT_LOCATION_RULES) {
      const specificity = specificityOf(rule);
      for (const kw of rule.keywords) {
        const normKw = normalizeArabicText(kw);
        if (
          normKw &&
          norm.includes(normKw) &&
          (!match ||
            specificity > match.specificity ||
            (specificity === match.specificity && normKw.length > match.length))
        ) {
          match = { rule, specificity, length: normKw.length };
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
  const regionById = new Map(regions.map((region) => [region.id, region]));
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
      // An area's parent may be a city or a governorate - the code seed parents these three to a
      // city and the live workspaces parent every area to a governorate - so the parent row's level
      // decides. The old return assumed the parent was the governorate: for an area hanging off a
      // city that put a city row's id in governorateId and left cityId empty, so the governorate
      // filter pointed at a city and the city filter at nothing.
      const parent = reg.parentId ? regionById.get(reg.parentId) : undefined;
      const parentCity = parent?.level === 'city' ? parent : undefined;
      const parentGovernorate = parent?.level === 'governorate'
        ? parent
        : parentCity?.parentId
          ? regionById.get(parentCity.parentId)
          : undefined;
      return {
        governorateId: parentGovernorate?.level === 'governorate' ? parentGovernorate.id : null,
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

  // A hierarchy column must hold a row of its own level. Rows written before the keyword rules and
  // the region fallback were fixed hold an area in city_id, or a city in governorate_id, and those
  // rows are still in the database. Read each id at the level its row actually has instead of
  // trusting the column it was stored in.
  let govRegion = input.governorateId ? regionById.get(input.governorateId) : undefined;
  let cityRegion = input.cityId ? regionById.get(input.cityId) : undefined;
  let areaRegion = input.areaId ? regionById.get(input.areaId) : undefined;
  // A stale city was sometimes stored in governorateId while its area was stored in cityId.
  // Move that area first so the city in governorateId can still be recovered below.
  if (govRegion?.level === 'city' && cityRegion?.level === 'area' && !areaRegion) {
    areaRegion = cityRegion;
    cityRegion = undefined;
  }
  if (govRegion && govRegion.level !== 'governorate') {
    if (govRegion.level === 'city' && !cityRegion) cityRegion = govRegion;
    else if (govRegion.level === 'area' && !areaRegion) areaRegion = govRegion;
    govRegion = undefined;
  }
  if (cityRegion && cityRegion.level !== 'city') {
    if (cityRegion.level === 'area' && !areaRegion) areaRegion = cityRegion;
    cityRegion = undefined;
  }
  if (areaRegion && areaRegion.level !== 'area') areaRegion = undefined;

  /** The nearest ancestor of a row at the given level, walking parents to the top. */
  const ancestorOfLevel = (region: Region | undefined, level: Region['level']): Region | undefined => {
    // Nothing in the database stops `parent_id` from pointing at a row that leads back to itself:
    // there is no foreign key on the column and no check on the chain. A cycle would spin here
    // forever and freeze the tab that renders the list, so the walk stops when it revisits a row.
    const visited = new Set<string>();
    let current = region?.parentId ? regionById.get(region.parentId) : undefined;
    while (current) {
      if (visited.has(current.id)) return undefined;
      visited.add(current.id);
      if (current.level === level) return current;
      current = current.parentId ? regionById.get(current.parentId) : undefined;
    }
    return undefined;
  };

  let govId = govRegion?.id ?? null;
  let cityId = cityRegion?.id ?? null;
  let areaId = areaRegion?.id ?? null;

  // The workspace's own region rows decide the hierarchy, not the constants a keyword rule carries.
  // The same region is seeded two ways in this database: the code seed puts El Gouna under Hurghada,
  // and the workspaces already in production hold El Gouna directly under the Red Sea governorate.
  // So the parent row's level is the only thing that says which, and a triple that contradicts it is
  // what `scripts/audit-tenant-integrity.mjs` counts as an inconsistent location.
  const reconcileWithRows = (
    governorate: string | null,
    city: string | null,
    area: string | null,
  ): InferredLocation => {
    let nextGovernorate = governorate;
    let nextCity = city;
    const nextArea = area;
    if (nextArea) {
      const areaRow = regionById.get(nextArea);
      const parent = areaRow?.parentId ? regionById.get(areaRow.parentId) : undefined;
      if (parent?.level === 'city') nextCity = parent.id;
      else if (parent?.level === 'governorate') nextCity = null;
      else if (!nextCity) {
        const parentCity = ancestorOfLevel(areaRow, 'city');
        if (parentCity) nextCity = parentCity.id;
      }
      const parentGovernorate = ancestorOfLevel(areaRow, 'governorate');
      if (parentGovernorate) nextGovernorate = parentGovernorate.id;
    } else if (nextCity) {
      const parentGovernorate = ancestorOfLevel(regionById.get(nextCity), 'governorate');
      if (parentGovernorate) nextGovernorate = parentGovernorate.id;
    }
    return { governorateId: nextGovernorate, cityId: nextCity, areaId: nextArea };
  };

  // Resolve what the caller already holds against the workspace's own rows before any keyword
  // inference runs. A company can carry a city without its governorate - the schema allows it - and
  // if inference matched an area from a different governorate it would then replace the city the
  // user chose with that area's parent. Explicit ids win; inference only fills what is missing.
  const explicit = reconcileWithRows(govId, cityId, areaId);
  govId = explicit.governorateId;
  cityId = explicit.cityId;
  areaId = explicit.areaId;

  // If cityId or governorateId is still missing, infer from regionLabel first, then address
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

  return reconcileWithRows(govId, cityId, areaId);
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
