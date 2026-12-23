import { inferLocationHierarchy, qualifierForCountry, resolveCompanyLocation } from './location';
import { matchesNormalizedQuery, normalizeArabicText } from './normalization';
import type { Company, CompanyFilterParams, ReferenceDataBundle } from '../types/crm';

export type CompanySortField =
  | 'updatedAt'
  | 'name'
  | 'sector'
  | 'location'
  | 'roomCount'
  | 'websiteStatus'
  | 'stage'
  | 'lastContactAt';

// The haystack for a row does not change while the user types, so it is built once per
// company and reused. Rebuilding it for every row on every keystroke was the freeze.
const haystackCache = new WeakMap<object, { refs: unknown; text: string }>();

function companyHaystack(c: Company, refs: ReferenceDataBundle): string {
  const cached = haystackCache.get(c as object);
  if (cached && cached.refs === refs) return cached.text;

  const sector = refs.sectors.find((s) => s.id === c.sectorId);
  const loc = resolveCompanyLocation(c, refs, 'ar');
  const text = [
    c.searchText,
    c.nameAr,
    c.nameEn,
    c.address,
    c.regionLabel,
    c.phone,
    c.phoneE164,
    c.email,
    c.website,
    c.demoUrl,
    c.propertyType,
    c.notes,
    sector?.nameAr,
    sector?.nameEn,
    loc?.governorateName,
    loc?.cityName,
    loc?.countryName,
  ]
    .filter(Boolean)
    .join(' ');

  haystackCache.set(c as object, { refs, text });
  return text;
}

export function filterCompaniesList(
  companies: Company[],
  filters: CompanyFilterParams,
  refs?: ReferenceDataBundle,
): Company[] {
  const searchNorm = normalizeArabicText(filters.search);

  return companies.filter((c) => {
    if (!filters.includeDeleted && c.isDeleted) return false;

    if (searchNorm) {
      if (!refs) {
        const haystack = [c.searchText, c.nameAr, c.nameEn, c.address, c.regionLabel, c.phone, c.phoneE164, c.email, c.website, c.demoUrl, c.propertyType, c.notes]
          .filter(Boolean)
          .join(' ');
        if (!matchesNormalizedQuery(haystack, searchNorm)) return false;
      } else if (!matchesNormalizedQuery(companyHaystack(c, refs), searchNorm)) {
        return false;
      }
    }

    if (filters.sectorId && c.sectorId !== filters.sectorId) return false;
    if (filters.countryId && c.countryId !== filters.countryId) return false;

    if (filters.governorateId || filters.cityId || filters.areaId) {
      const inferred = inferLocationHierarchy(c, refs?.regions ?? [], qualifierForCountry(c.countryId));
      const effectiveGovId = c.governorateId ?? inferred.governorateId;
      const effectiveCityId = c.cityId ?? inferred.cityId;
      const effectiveAreaId = c.areaId ?? inferred.areaId;
      if (filters.governorateId && effectiveGovId !== filters.governorateId) return false;
      if (filters.cityId && effectiveCityId !== filters.cityId) return false;
      if (filters.areaId && effectiveAreaId !== filters.areaId) return false;
    }

    if (
      filters.propertyType &&
      !normalizeArabicText(c.propertyType).includes(normalizeArabicText(filters.propertyType))
    ) {
      return false;
    }

    if (filters.websiteStatus && c.websiteStatus !== filters.websiteStatus) return false;

    if (filters.demoFilter === 'with_demo' && !c.demoUrl?.trim()) return false;
    if (filters.demoFilter === 'without_demo' && Boolean(c.demoUrl?.trim())) return false;

    if (filters.stageCode && c.currentStageCode !== filters.stageCode) return false;
    if (filters.tagId && !c.tagIds.includes(filters.tagId)) return false;
    if (filters.sourceId && c.sourceId !== filters.sourceId) return false;
    if (filters.missingWebsite && c.websiteStatus !== 'none' && Boolean(c.website)) return false;
    if (filters.missingPhone && Boolean(c.phoneE164 || c.phone)) return false;

    if (filters.noContactDays && filters.noContactDays > 0) {
      const cutoff = new Date(Date.now() - filters.noContactDays * 24 * 60 * 60 * 1000);
      if (c.lastContactAt && c.lastContactAt > cutoff) return false;
    }

    return true;
  });
}

export function sortCompaniesList(
  companies: Company[],
  sortBy: CompanySortField,
  sortDir: 'asc' | 'desc',
  refs: ReferenceDataBundle,
  locale: 'ar' | 'en',
): Company[] {
  const dirMul = sortDir === 'asc' ? 1 : -1;
  const sectorMap = new Map(refs.sectors.map((s) => [s.id, s]));
  const stagePositionMap = new Map<string, number>();
  for (const st of refs.pipelineStages) {
    stagePositionMap.set(`${st.sectorId}:${st.code}`, st.position);
    if (!stagePositionMap.has(st.code)) {
      stagePositionMap.set(st.code, st.position);
    }
  }

  const collator = new Intl.Collator(locale === 'ar' ? 'ar' : 'en', {
    sensitivity: 'base',
    numeric: true,
  });

  const copy = [...companies];
  copy.sort((a, b) => {
    switch (sortBy) {
      case 'name': {
        const na = (locale === 'ar' ? a.nameAr || a.nameEn : a.nameEn || a.nameAr) ?? '';
        const nb = (locale === 'ar' ? b.nameAr || b.nameEn : b.nameEn || b.nameAr) ?? '';
        return collator.compare(na, nb) * dirMul;
      }
      case 'sector': {
        const sa = sectorMap.get(a.sectorId);
        const sb = sectorMap.get(b.sectorId);
        const la = sa ? (locale === 'ar' ? sa.nameAr : sa.nameEn) : '';
        const lb = sb ? (locale === 'ar' ? sb.nameAr : sb.nameEn) : '';
        return collator.compare(la, lb) * dirMul;
      }
      case 'location': {
        const la = resolveCompanyLocation(a, refs, locale).hierarchyLabel;
        const lb = resolveCompanyLocation(b, refs, locale).hierarchyLabel;
        return collator.compare(la, lb) * dirMul;
      }
      case 'roomCount': {
        const ra = a.roomCount;
        const rb = b.roomCount;
        if (ra === null && rb === null) return 0;
        if (ra === null) return 1;
        if (rb === null) return -1;
        return (ra - rb) * dirMul;
      }
      case 'websiteStatus':
        return a.websiteStatus.localeCompare(b.websiteStatus) * dirMul;
      case 'stage': {
        const pa =
          stagePositionMap.get(`${a.sectorId}:${a.currentStageCode ?? 'new'}`) ??
          stagePositionMap.get(a.currentStageCode ?? 'new') ??
          99;
        const pb =
          stagePositionMap.get(`${b.sectorId}:${b.currentStageCode ?? 'new'}`) ??
          stagePositionMap.get(b.currentStageCode ?? 'new') ??
          99;
        return (pa - pb) * dirMul;
      }
      case 'lastContactAt': {
        const ta = a.lastContactAt?.getTime() ?? null;
        const tb = b.lastContactAt?.getTime() ?? null;
        if (ta === null && tb === null) return 0;
        if (ta === null) return 1;
        if (tb === null) return -1;
        return (ta - tb) * dirMul;
      }
      case 'updatedAt':
      default: {
        const ta = a.updatedAt?.getTime() ?? a.createdAt?.getTime() ?? 0;
        const tb = b.updatedAt?.getTime() ?? b.createdAt?.getTime() ?? 0;
        return (ta - tb) * dirMul;
      }
    }
  });

  return copy;
}
