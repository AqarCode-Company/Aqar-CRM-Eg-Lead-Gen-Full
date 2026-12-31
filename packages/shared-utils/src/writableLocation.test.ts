import { describe, expect, it } from 'vitest';
import { validateWritableLocation } from './writableLocation';

const region = (
  id: string,
  level: 'governorate' | 'city' | 'area',
  parentId: string | null,
  extra: Partial<{
    ownerId: string;
    countryId: string;
    isActive: boolean;
  }> = {},
) => ({
  id,
  ownerId: 'workspace-a',
  level,
  countryId: 'eg',
  parentId,
  isActive: true,
  ...extra,
});

const regions = [
  region('gov', 'governorate', null),
  region('city', 'city', 'gov'),
  region('area', 'area', 'city'),
];
const inferred = { governorateId: 'gov', cityId: 'city', areaId: 'area' };

describe('writable locations', () => {
  it('keeps a valid active hierarchy from the authenticated workspace', () => {
    expect(validateWritableLocation(inferred, { countryId: 'eg' }, regions, 'workspace-a')).toEqual(inferred);
  });

  it('keeps a governorate-level area only when no city is selected', () => {
    const directArea = region('direct-area', 'area', 'gov');
    expect(validateWritableLocation(
      { governorateId: 'gov', cityId: null, areaId: 'direct-area' },
      { countryId: 'eg' },
      [...regions, directArea],
      'workspace-a',
    )).toEqual({ governorateId: 'gov', cityId: null, areaId: 'direct-area' });
  });

  it('rejects a governorate-level area when a valid city is selected', () => {
    const directArea = region('direct-area', 'area', 'gov');
    expect(validateWritableLocation(
      { governorateId: 'gov', cityId: 'city', areaId: 'direct-area' },
      { countryId: 'eg' },
      [...regions, directArea],
      'workspace-a',
    )).toEqual({ governorateId: 'gov', cityId: 'city', areaId: null });
  });

  it('drops missing, inactive, foreign-country, foreign-workspace and wrong-level areas', () => {
    const invalidAreas = [
      null,
      { ...regions[2]!, isActive: false },
      { ...regions[2]!, countryId: 'sa' },
      { ...regions[2]!, ownerId: 'workspace-b' },
      { ...regions[2]!, level: 'city' as const },
      { ...regions[2]!, parentId: 'another-city' },
    ];

    for (const area of invalidAreas) {
      const refs = [...regions.slice(0, 2), ...(area ? [area] : [])];
      expect(validateWritableLocation(inferred, { countryId: 'eg' }, refs, 'workspace-a')).toEqual({
        governorateId: 'gov',
        cityId: 'city',
        areaId: null,
      });
    }
  });

  it('drops a foreign-workspace governorate and its descendants', () => {
    const foreign = regions.map((item) => ({ ...item, ownerId: 'workspace-b' }));
    expect(validateWritableLocation(inferred, { countryId: 'eg' }, foreign, 'workspace-a')).toEqual({
      governorateId: null,
      cityId: null,
      areaId: null,
    });
  });

  it('retains an explicitly selected valid governorate when inferred IDs are missing', () => {
    expect(validateWritableLocation(
      { governorateId: 'missing', cityId: 'missing-city', areaId: 'missing-area' },
      { countryId: 'eg', governorateId: 'gov' },
      regions,
      'workspace-a',
    )).toEqual({ governorateId: 'gov', cityId: null, areaId: null });
  });
});
