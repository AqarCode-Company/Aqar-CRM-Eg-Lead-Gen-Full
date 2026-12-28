import { describe, expect, it } from 'vitest';
import { placeDefaults, sectorsInMarket } from './scopeDefaults';
import type { Region, Sector } from './types';

const sector = (id: string, lineage: string[]): Sector => ({
  id,
  ownerId: 'w',
  code: id,
  nameAr: id,
  nameEn: id,
  sortOrder: 0,
  isActive: true,
  createdAt: null,
  updatedAt: null,
  lineage,
});

const region = (id: string, level: Region['level'], parentId: string | null): Region => ({
  id,
  ownerId: 'w',
  countryId: 'eg',
  parentId,
  level,
  nameAr: id,
  nameEn: id,
  normalizedName: id,
  isActive: true,
  createdAt: null,
  updatedAt: null,
});

const sectors = [
  sector('hotel', ['hotel', 'hospitality', 'proptech']),
  sector('hostel', ['hostel', 'hospitality', 'proptech']),
  sector('event_halls', ['event_halls', 'venues', 'proptech']),
  sector('clinic', ['clinic', 'health', 'medtech']),
];

describe('the types a form offers under the header market', () => {
  it('offers every type when no market is picked', () => {
    expect(sectorsInMarket(sectors, '')).toHaveLength(4);
  });

  it('offers only the picked type', () => {
    expect(sectorsInMarket(sectors, 'hostel').map((s) => s.id)).toEqual(['hostel']);
  });

  it('offers every type inside a picked niche', () => {
    expect(sectorsInMarket(sectors, 'hospitality').map((s) => s.id)).toEqual(['hotel', 'hostel']);
  });

  it('offers every type inside a picked business', () => {
    expect(sectorsInMarket(sectors, 'proptech').map((s) => s.id)).toEqual(['hotel', 'hostel', 'event_halls']);
  });

  it('narrows nothing for a market it does not know', () => {
    expect(sectorsInMarket(sectors, 'gone')).toHaveLength(4);
  });

  it('reads a type with no lineage as standing alone', () => {
    const bare = sector('hotel', []);
    delete bare.lineage;
    expect(sectorsInMarket([bare], 'hotel')).toEqual([bare]);
  });
});

describe('the place a form starts with under the header place', () => {
  const regions = [
    region('cairo', 'governorate', null),
    region('nasr', 'city', 'cairo'),
    region('zone7', 'area', 'nasr'),
  ];
  const countries = new Set(['eg']);

  it('starts empty when no place is picked', () => {
    expect(placeDefaults('', regions, countries)).toEqual({ countryId: '', governorateId: '', cityId: '', areaId: '' });
  });

  it('fills the country alone for a country', () => {
    expect(placeDefaults('eg', regions, countries).countryId).toBe('eg');
  });

  it('fills the country alone for one side of a country', () => {
    expect(placeDefaults('eg:south', regions, countries)).toEqual({ countryId: 'eg', governorateId: '', cityId: '', areaId: '' });
  });

  it('fills the city and governorate above a picked area', () => {
    expect(placeDefaults('zone7', regions, countries)).toEqual({
      countryId: 'eg',
      governorateId: 'cairo',
      cityId: 'nasr',
      areaId: 'zone7',
    });
  });

  it('starts empty for a place it does not know', () => {
    expect(placeDefaults('gone', regions, countries).countryId).toBe('');
  });

  it('stops on a loop in the region parents', () => {
    const looped = [region('a', 'city', 'b'), region('b', 'governorate', 'a')];
    expect(placeDefaults('a', looped, countries)).toMatchObject({ cityId: 'a', governorateId: 'b' });
  });
});
