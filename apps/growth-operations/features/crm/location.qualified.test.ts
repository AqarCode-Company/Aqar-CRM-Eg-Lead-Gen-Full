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

/**
 * Red Sea and North Coast, at the levels the seed regions actually declare: El Gouna, Sahl Hasheesh
 * and the North Coast are `area` rows under a city, not cities themselves. Ported with the rule fix
 * from #327 so this copy behaves like the deployed one.
 */
const coastal = (id: string, level: Region['level'], nameAr: string, parentId: string | null): Region =>
  ({
    id, ownerId: 'u1', countryId: 'ctr_eg', parentId, level, nameAr, nameEn: id,
    normalizedName: nameAr, isActive: true, createdAt: null, updatedAt: null,
  }) as Region;

const COASTAL_REGIONS: Region[] = [
  coastal('eg_gov_red_sea', 'governorate', 'البحر الأحمر', null),
  coastal('eg_gov_matrouh', 'governorate', 'مطروح', null),
  coastal('eg_city_hurghada', 'city', 'الغردقة', 'eg_gov_red_sea'),
  coastal('eg_city_el_gouna', 'area', 'الجونة', 'eg_city_hurghada'),
  coastal('eg_city_sahl_hasheesh', 'area', 'سهل حشيش', 'eg_city_hurghada'),
  coastal('eg_city_alamein', 'city', 'العلمين', 'eg_gov_matrouh'),
  coastal('eg_city_north_coast', 'area', 'الساحل الشمالي', 'eg_city_alamein'),
];

describe('coastal locations keep their own level', () => {
  it('places an area-level seed row in areaId and its city in cityId', () => {
    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', regionLabel: 'الجونة' }, COASTAL_REGIONS, (id) => id),
    ).toEqual({ governorateId: 'eg_gov_red_sea', cityId: 'eg_city_hurghada', areaId: 'eg_city_el_gouna' });

    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', regionLabel: 'الساحل الشمالي' }, COASTAL_REGIONS, (id) => id),
    ).toEqual({ governorateId: 'eg_gov_matrouh', cityId: 'eg_city_alamein', areaId: 'eg_city_north_coast' });
  });

  it('never writes a city id into governorateId when the region list is the only match', () => {
    const regions: Region[] = [...COASTAL_REGIONS, coastal('eg_area_shaab_saad', 'area', 'شعاب سعد', 'eg_city_hurghada')];

    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', regionLabel: 'شعاب سعد' }, regions, (id) => id),
    ).toEqual({ governorateId: 'eg_gov_red_sea', cityId: 'eg_city_hurghada', areaId: 'eg_area_shaab_saad' });
  });

  it('reads a stored row at the level it actually has when the column disagrees', () => {
    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', cityId: 'eg_city_el_gouna' }, COASTAL_REGIONS, (id) => id),
    ).toEqual({ governorateId: 'eg_gov_red_sea', cityId: 'eg_city_hurghada', areaId: 'eg_city_el_gouna' });

    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', governorateId: 'eg_city_hurghada' }, COASTAL_REGIONS, (id) => id),
    ).toEqual({ governorateId: 'eg_gov_red_sea', cityId: 'eg_city_hurghada', areaId: null });
  });
  it('recovers a city and area stored one column too high', () => {
    expect(
      inferLocationHierarchy(
        { countryId: 'ctr_eg', governorateId: 'eg_city_hurghada', cityId: 'eg_city_el_gouna' },
        COASTAL_REGIONS,
        (id) => id,
      ),
    ).toEqual({ governorateId: 'eg_gov_red_sea', cityId: 'eg_city_hurghada', areaId: 'eg_city_el_gouna' });
  });

  it('takes the hierarchy from the area row the workspace actually has', () => {
    // The live workspaces hold their areas directly under a governorate; the code seed puts these
    // three under a city. The parent row decides, so both shapes store a triple their own rows
    // agree with, and neither stores a city the area does not hang off.
    const governorateParented: Region[] = COASTAL_REGIONS.map((region) =>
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
      inferLocationHierarchy({ countryId: 'ctr_eg', regionLabel: 'الجونة' }, COASTAL_REGIONS, (id) => id),
    ).toEqual({ governorateId: 'eg_gov_red_sea', cityId: 'eg_city_hurghada', areaId: 'eg_city_el_gouna' });
  });

  it('prefers a specific city match over a longer containing governorate keyword', () => {
    expect(
      inferLocationHierarchy({ countryId: 'ws_ctr_eg', regionLabel: 'بدر، القاهرة' }, [], (id) => `ws_${id}`),
    ).toEqual({
      governorateId: 'ws_eg_gov_cairo',
      cityId: 'ws_eg_city_badr',
      areaId: null,
    });
    expect(
      inferLocationHierarchy({ countryId: 'ws_ctr_eg', regionLabel: 'الدقي، الجيزة' }, [], (id) => `ws_${id}`),
    ).toEqual({
      governorateId: 'ws_eg_gov_giza',
      cityId: 'ws_eg_city_dokki',
      areaId: null,
    });
  });

  it('terminates when region rows contain a parent cycle', () => {
    const base = COASTAL_REGIONS[0]!;
    const cyclic: Region[] = [
      { ...base, id: 'cyc_a', level: 'city', parentId: 'cyc_b' },
      { ...base, id: 'cyc_b', level: 'city', parentId: 'cyc_a' },
    ];
    expect(
      inferLocationHierarchy({ countryId: 'ctr_eg', cityId: 'cyc_a' }, cyclic, (id) => id),
    ).toEqual({ governorateId: null, cityId: 'cyc_a', areaId: null });
  });

  it('keeps the city a caller selected when the label names another governorate', () => {
    // A company can hold a city without its governorate: the schema allows it and the form writes
    // it. Inference used to run first, match the North Coast area from the label, and let the final
    // reconciliation replace Hurghada with that area's parent. Explicit ids are resolved against the
    // workspace's rows first, so the city the person chose survives a label that names somewhere else.
    expect(
      inferLocationHierarchy(
        { countryId: 'ctr_eg', cityId: 'eg_city_hurghada', regionLabel: 'الساحل الشمالي' },
        COASTAL_REGIONS,
        (id) => id,
      ),
    ).toEqual({ governorateId: 'eg_gov_red_sea', cityId: 'eg_city_hurghada', areaId: null });
  });
});
