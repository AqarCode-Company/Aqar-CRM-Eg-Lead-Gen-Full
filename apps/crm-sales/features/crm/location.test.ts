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

  it('returns El Gouna as an area, leaving the city to its parent row', () => {
    // With no area row on disk, no rule may invent Hurghada; the parent decides.
    const result = inferLocationHierarchy({
      countryId: 'ws_ctr_eg',
      regionLabel: 'الجونة',
    }, [], qualify);

    expect(result).toEqual({
      governorateId: 'ws_eg_gov_red_sea',
      cityId: null,
      areaId: 'ws_eg_city_el_gouna',
    });
  });

  it('returns North Coast as an area under Alamein when its parent row says so', () => {
    const rows: Region[] = [
      region('ws_eg_city_alamein', 'city', 'ws_eg_gov_matrouh'),
      region('ws_eg_city_north_coast', 'area', 'ws_eg_city_alamein'),
    ];
    const result = inferLocationHierarchy({
      countryId: 'ws_ctr_eg',
      regionLabel: 'الساحل الشمالي',
    }, rows, qualify);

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

describe('Egypt location inference ranks a specific place over a broad one', () => {
  const qualify = qualifierForCountry('ws_ctr_eg');

  it('answers with the area when the text names an area and a broader city', () => {
    // "مراسي، العلمين" is how the address field holds it: Marassi is the area under Alamein, so
    // ranking by keyword length alone answered with the Alamein city rule and dropped the area.
    const result = inferLocationHierarchy({
      countryId: 'ws_ctr_eg',
      address: 'مراسي، العلمين',
    }, [], qualify);

    expect(result).toEqual({
      governorateId: 'ws_eg_gov_matrouh',
      cityId: null,
      areaId: 'ws_eg_city_north_coast',
    });
  });
});

describe('Egypt location inference reads an area parent at its own level', () => {
  const qualify = qualifierForCountry('ws_ctr_eg');
  const rows: Region[] = [
    region('ws_eg_gov_red_sea', 'governorate', null),
    region('ws_eg_city_hurghada', 'city', 'ws_eg_gov_red_sea'),
    region('ws_eg_area_el_zohour', 'area', 'ws_eg_city_hurghada'),
  ];

  it('puts an area whose parent is a city under that city and its governorate', () => {
    // The seed parents El Gouna, Sahl Hasheesh and North Coast to a city. Reading the parent as the
    // governorate put a city id in governorateId and left cityId empty.
    const result = inferLocationHierarchy({
      countryId: 'ws_ctr_eg',
      address: 'ws_eg_area_el_zohour',
    }, rows, qualify);

    expect(result).toEqual({
      governorateId: 'ws_eg_gov_red_sea',
      cityId: 'ws_eg_city_hurghada',
      areaId: 'ws_eg_area_el_zohour',
    });
  });

  it('never copies an unverified parent id into the governorate column', () => {
    // Only the area row is loaded here, so nothing says what its parent's level is. Reading the
    // parent as the governorate wrote a city id into governorateId; the column stays empty instead.
    const areaOnly: Region[] = [region('ws_eg_area_el_zohour', 'area', 'ws_eg_city_hurghada')];

    const result = inferLocationHierarchy({
      countryId: 'ws_ctr_eg',
      address: 'ws_eg_area_el_zohour',
    }, areaOnly, qualify);

    expect(result).toEqual({
      governorateId: null,
      cityId: null,
      areaId: 'ws_eg_area_el_zohour',
    });
  });
});
