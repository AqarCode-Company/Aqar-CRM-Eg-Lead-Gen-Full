import { describe, expect, it } from 'vitest';
import { inferLocationHierarchy, qualifierForCountry } from './location';
import type { Region } from './types';

function region(id: string, level: Region['level'], parentId: string | null): Region {
  return {
    id,
    ownerId: 'workspace',
    countryId: 'ws_ctr_eg',
    parentId,
    level,
    nameAr: id,
    nameEn: id,
    normalizedName: id,
    isActive: true,
    createdAt: null,
    updatedAt: null,
  };
}

describe('Egypt location inference for workspace-qualified country IDs', () => {
  const qualify = qualifierForCountry('ws_ctr_eg');

  it('prefers the specific Zamalek phrase over the broader July 26 street alias', () => {
    const result = inferLocationHierarchy({
      countryId: 'ws_ctr_eg',
      address: '26 يوليو الزمالك',
    }, [], qualify);

    expect(result).toEqual({
      governorateId: 'ws_eg_gov_cairo',
      cityId: 'ws_eg_city_zamalek',
      areaId: null,
    });
  });

  it('returns El Gouna as an area under Hurghada, not as a city', () => {
    const result = inferLocationHierarchy({
      countryId: 'ws_ctr_eg',
      regionLabel: 'الجونة',
    }, [], qualify);

    expect(result).toEqual({
      governorateId: 'ws_eg_gov_red_sea',
      cityId: 'ws_eg_city_hurghada',
      areaId: 'ws_eg_city_el_gouna',
    });
  });

  it('returns North Coast as an area under Alamein', () => {
    const result = inferLocationHierarchy({
      countryId: 'ws_ctr_eg',
      regionLabel: 'الساحل الشمالي',
    }, [], qualify);

    expect(result).toEqual({
      governorateId: 'ws_eg_gov_matrouh',
      cityId: 'ws_eg_city_alamein',
      areaId: 'ws_eg_city_north_coast',
    });
  });

  it('keeps region levels aligned with the seeded hierarchy', () => {
    expect(region('ws_eg_city_hurghada', 'city', 'ws_eg_gov_red_sea').level).toBe('city');
    expect(region('ws_eg_city_el_gouna', 'area', 'ws_eg_city_hurghada').level).toBe('area');
  });
});
