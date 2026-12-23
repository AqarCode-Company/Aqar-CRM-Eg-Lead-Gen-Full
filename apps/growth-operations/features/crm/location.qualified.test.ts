import { describe, expect, it } from 'vitest';
import { inferLocationHierarchy, qualifierForCountry } from './location';
import type { Region } from './types';

/**
 * Location inference has to answer two questions at once on a seeded workspace: which rule wins,
 * and what id the caller should store.
 *
 * The rule question is the longest keyword match - "المنيل القديم" is Old Cairo, not Manial, even
 * though "المنيل" also matches and sits earlier in the rule list. The id question is the workspace
 * qualifier: the seeded region rows are stored as `<workspace>_<seed_id>`, so a bare rule id points
 * at a row the workspace does not have. `tests/crm-core.test.ts` covers the same rule for the root
 * app's copy of this module.
 */
const WORKSPACE = 'ws';

const region = (id: string, level: Region['level'], nameAr: string, parentId: string | null): Region =>
  ({
    id,
    ownerId: WORKSPACE,
    countryId: 'ws_ctr_eg',
    parentId,
    level,
    nameAr,
    nameEn: id,
    normalizedName: nameAr,
    isActive: true,
    createdAt: null,
    updatedAt: null,
  }) as Region;

const SEEDED_REGIONS: Region[] = [
  region('ws_eg_gov_cairo', 'governorate', 'القاهرة', null),
  region('ws_eg_city_old_cairo', 'city', 'مصر القديمة', 'ws_eg_gov_cairo'),
  region('ws_eg_city_manial', 'city', 'المنيل', 'ws_eg_gov_cairo'),
];

describe('location inference on a seeded workspace', () => {
  it('takes the longest matching keyword, not the first rule that matches', () => {
    const inferred = inferLocationHierarchy(
      { countryId: 'ws_ctr_eg', regionLabel: 'المنيل القديم', address: null },
      SEEDED_REGIONS,
      qualifierForCountry('ws_ctr_eg'),
    );

    expect(inferred.cityId).toBe('ws_eg_city_old_cairo');
    expect(inferred.cityId).not.toBe('ws_eg_city_manial');
  });

  it('returns ids the workspace actually has, so the stored location resolves', () => {
    const inferred = inferLocationHierarchy(
      { countryId: 'ws_ctr_eg', regionLabel: 'المنيل القديم', address: 'شارع مار جرجس' },
      SEEDED_REGIONS,
      qualifierForCountry('ws_ctr_eg'),
    );

    const seeded = new Set(SEEDED_REGIONS.map((r) => r.id));
    expect(seeded.has(inferred.governorateId as string)).toBe(true);
    expect(seeded.has(inferred.cityId as string)).toBe(true);
    expect(inferred.governorateId).toBe('ws_eg_gov_cairo');
  });

  it('still answers with bare ids for a workspace seeded before the migration', () => {
    const bare = SEEDED_REGIONS.map((r) => ({
      ...r,
      id: r.id.replace('ws_', ''),
      countryId: 'ctr_eg',
      parentId: r.parentId ? r.parentId.replace('ws_', '') : null,
    }));

    const inferred = inferLocationHierarchy(
      { countryId: 'ctr_eg', regionLabel: 'المنيل القديم', address: null },
      bare,
      qualifierForCountry('ctr_eg'),
    );

    expect(inferred.governorateId).toBe('eg_gov_cairo');
    expect(inferred.cityId).toBe('eg_city_old_cairo');
  });
});
