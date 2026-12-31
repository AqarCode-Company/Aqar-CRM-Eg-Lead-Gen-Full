import { describe, expect, it } from 'vitest';
import { validateWritableLocation } from './writableLocation';

const regions = [
  { id: 'gov', level: 'governorate' as const, countryId: 'eg', parentId: null, isActive: true },
  { id: 'city', level: 'city' as const, countryId: 'eg', parentId: 'gov', isActive: true },
  { id: 'area', level: 'area' as const, countryId: 'eg', parentId: 'city', isActive: true },
];
const inferred = { governorateId: 'gov', cityId: 'city', areaId: 'area' };

describe('writable locations', () => {
  it('keeps a valid workspace reference hierarchy', () => {
    expect(validateWritableLocation(inferred, { countryId: 'eg' }, regions)).toEqual(inferred);
  });
  it('drops missing, inactive, foreign-country and unrelated areas', () => {
    for (const area of [
      null,
      { ...regions[2]!, isActive: false },
      { ...regions[2]!, countryId: 'other' },
      { ...regions[2]!, parentId: 'another-city' },
    ]) {
      const refs = [...regions.slice(0, 2), ...(area ? [area] : [])];
      expect(validateWritableLocation(inferred, { countryId: 'eg' }, refs)).toEqual({
        governorateId: 'gov', cityId: 'city', areaId: null,
      });
    }
  });
  it('retains a valid selected governorate if a seed id does not exist', () => {
    expect(validateWritableLocation(
      { governorateId: 'missing', cityId: 'missing-city', areaId: 'missing-area' },
      { countryId: 'eg', governorateId: 'gov' }, regions,
    )).toEqual({ governorateId: 'gov', cityId: null, areaId: null });
  });
});
