import { describe, expect, it } from 'vitest';
import { buildCompanyUpdateDiff } from './companyUpdateDiff';

const derived = {
  searchTokens: ['nameAr', 'governorateId', 'cityId'],
  searchText: ['nameAr', 'governorateId', 'cityId'],
  updatedAt: [] as string[],
};

const stored = {
  nameAr: 'فندق النيل',
  nameEn: null,
  governorateId: 'eg_gov_cairo',
  cityId: 'eg_city_abdeen',
  areaId: null,
  regionLabel: 'القاهرة',
  notes: 'عميل مهم',
  tagIds: ['t1', 't2'],
  roomCount: 40,
};

describe('buildCompanyUpdateDiff', () => {
  it('never rewrites location ids the form did not touch', () => {
    // The form opened, the user edited only the note, and the location selects came back
    // with the stored ids. They must not appear in the update at all.
    const next = { ...stored, notes: 'عميل مهم جدا' };
    const { changed } = buildCompanyUpdateDiff(next, stored, derived);
    expect(Object.keys(changed)).toEqual(['notes']);
    expect(changed).not.toHaveProperty('governorateId');
    expect(changed).not.toHaveProperty('cityId');
    expect(changed).not.toHaveProperty('areaId');
  });

  it('writes an empty value only when the user cleared a field that had one', () => {
    const { changed } = buildCompanyUpdateDiff({ ...stored, notes: null }, stored, derived);
    expect(changed.notes).toBeNull();

    // An empty value that was already empty is not a change.
    const untouched = buildCompanyUpdateDiff(
      { ...stored, areaId: null, regionLabel: null },
      { ...stored, regionLabel: null },
      derived,
    );
    expect(untouched.changed).not.toHaveProperty('areaId');
    expect(untouched.changed).not.toHaveProperty('regionLabel');
  });

  it('writes nothing at all when the form is saved untouched', () => {
    const { changed, derivedKeys } = buildCompanyUpdateDiff(stored, stored, derived);
    expect(changed).toEqual({});
    expect(derivedKeys).toEqual([]);
  });

  it('rewrites the search text only when a field it is built from changed', () => {
    const fromNote = buildCompanyUpdateDiff({ ...stored, notes: 'x' }, stored, derived);
    expect(fromNote.derivedKeys).not.toContain('searchText');
    expect(fromNote.derivedKeys).toContain('updatedAt');

    const fromName = buildCompanyUpdateDiff({ ...stored, nameAr: 'فندق النيل بلازا' }, stored, derived);
    expect(fromName.derivedKeys).toContain('searchText');
    expect(fromName.derivedKeys).toContain('searchTokens');
  });

  it('compares timestamps by value, not by object identity', () => {
    const at = new Date('2026-12-17T09:00:00Z');
    const prevAt = { toMillis: () => at.getTime() };
    const { changed } = buildCompanyUpdateDiff(
      { ...stored, nextActionDueAt: at },
      { ...stored, nextActionDueAt: prevAt },
      derived,
    );
    expect(changed).not.toHaveProperty('nextActionDueAt');
  });
});
