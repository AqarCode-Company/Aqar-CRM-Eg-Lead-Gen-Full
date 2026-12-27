import { describe, expect, it } from 'vitest';
import { filterCompaniesList, sortCompaniesList } from './company-query';
import type { Company, ReferenceDataBundle } from './types';

describe('the company list, filtered and sorted', () => {
  it('filters by demoFilter and multi-field search and sorts roomCount with nulls last', () => {
    const emptyRefs: ReferenceDataBundle = {
      sectors: [
        { id: 'sec_hotels', ownerId: 'u1', code: 'hotels', nameAr: 'فنادق', nameEn: 'Hotels', sortOrder: 1, isActive: true, createdAt: null, updatedAt: null },
      ],
      countries: [],
      regions: [],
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
