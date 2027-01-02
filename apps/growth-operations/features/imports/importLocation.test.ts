import { describe, expect, it } from 'vitest';
import type { Region } from '../crm/types';
import { inferWritableImportLocation } from './importLocation';

const region = (
  id: string,
  level: Region['level'],
  parentId: string | null,
  extra: Partial<Region> = {},
): Region => ({
  id,
  level,
  parentId,
  ownerId: 'ws',
  countryId: 'ws_ctr_eg',
  nameAr: id,
  nameEn: id,
  normalizedName: id,
  isActive: true,
  createdAt: null,
  updatedAt: null,
  ...extra,
});
const qualify = (id: string) => 'ws_' + id;
const regions = [
  region('ws_eg_gov_red_sea', 'governorate', null),
  region('ws_eg_city_hurghada', 'city', 'ws_eg_gov_red_sea'),
  region('ws_eg_city_el_gouna', 'area', 'ws_eg_city_hurghada'),
];
const input = { countryId: 'ws_ctr_eg', regionLabel: 'الجونة' };

describe('writable import locations', () => {
  it('preserves a valid workspace hierarchy', () => {
    expect(inferWritableImportLocation(input, regions, 'ws', qualify)).toEqual({
      governorateId: 'ws_eg_gov_red_sea',
      cityId: 'ws_eg_city_hurghada',
      areaId: 'ws_eg_city_el_gouna',
    });
  });

  it('does not write a missing, inactive, foreign-country or foreign-workspace area from a seed rule', () => {
    const invalidAreas = [
      undefined,
      { ...regions[2]!, isActive: false },
      { ...regions[2]!, countryId: 'ws_ctr_sa' },
      { ...regions[2]!, ownerId: 'another-workspace' },
    ];
    for (const area of invalidAreas) {
      const available = [...regions.slice(0, 2), ...(area ? [area] : [])];
      expect(inferWritableImportLocation(input, available, 'ws', qualify).areaId).toBeNull();
    }
  });

  it('retains a valid selected governorate when an inferred seed ID is unavailable', () => {
    const selected = region('custom-gov', 'governorate', null);
    expect(inferWritableImportLocation(
      { ...input, governorateId: selected.id },
      [selected],
      'ws',
      qualify,
    )).toEqual({ governorateId: selected.id, cityId: null, areaId: null });
  });

  it('rejects an area with an inconsistent parent', () => {
    const inconsistent = regions.map((item) =>
      item.level === 'area' ? { ...item, parentId: 'other-city' } : item,
    );
    expect(inferWritableImportLocation(input, inconsistent, 'ws', qualify).areaId).toBeNull();
  });
  it('resolves a combined Gharbia markaz and locality label into the full workspace hierarchy', () => {
    const gharbiaRegions = [
      region('ws_eg_gov_gharbia', 'governorate', null, { nameAr: 'الغربية', nameEn: 'Gharbia' }),
      region('ws_gh_city_tanta', 'city', 'ws_eg_gov_gharbia', { nameAr: 'طنطا', nameEn: 'Tanta' }),
      region('ws_gh_area_sabrebay', 'area', 'ws_gh_city_tanta', { nameAr: 'سبرباي', nameEn: 'Sabre Bay' }),
    ];
    expect(inferWritableImportLocation(
      { countryId: 'ws_ctr_eg', regionLabel: 'مركز طنطا · سبرباي' },
      gharbiaRegions,
      'ws',
      qualify,
    )).toEqual({
      governorateId: 'ws_eg_gov_gharbia',
      cityId: 'ws_gh_city_tanta',
      areaId: 'ws_gh_area_sabrebay',
    });
  });

});
