// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SEED_REGIONS } from './seedRegions';

/**
 * A new workspace is seeded with these regions in one ordered batch on first sign-in. The database
 * rejects the whole batch when one row breaks the region chain, and the user is left on the error
 * screen instead of the CRM shell, so the chain and the insert order are both checked here.
 *
 * The rules mirror the `crm.regions` check in `api/_lib/db.ts`.
 */
const EXPECTED_PARENT_LEVEL: Record<string, string | null> = {
  governorate: null,
  city: 'governorate',
  area: 'city',
};

describe('seeded regions', () => {
  it('has unique ids', () => {
    const ids = SEED_REGIONS.map((region) => region.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('uses only the three known levels', () => {
    for (const region of SEED_REGIONS) {
      expect(Object.keys(EXPECTED_PARENT_LEVEL)).toContain(region.level);
    }
  });

  it('gives every region the parent level the database requires, in the same country', () => {
    const byId = new Map(SEED_REGIONS.map((region) => [region.id, region]));
    for (const region of SEED_REGIONS) {
      const expected = EXPECTED_PARENT_LEVEL[region.level];
      if (expected === null) {
        expect(region.parentId, `${region.id} is a ${region.level} and cannot have a parent`).toBeNull();
        continue;
      }
      expect(region.parentId, `${region.id} is a ${region.level} and needs a parent`).not.toBeNull();
      const parent = byId.get(String(region.parentId));
      expect(parent, `${region.id} points at a parent that is not seeded`).toBeDefined();
      expect(parent?.level, `${region.id} must sit directly under a ${expected}`).toBe(expected);
      expect(parent?.countryId, `${region.id} and its parent must be in the same country`).toBe(region.countryId);
    }
  });

  it('lists every parent before its children, because the seed writes the list in order', () => {
    const seen = new Set<string>();
    for (const region of SEED_REGIONS) {
      if (region.parentId !== null) {
        expect(seen, `${region.id} is written before its parent ${region.parentId}`).toContain(region.parentId);
      }
      seen.add(region.id);
    }
  });

  it('splits a new workspace into the same directions the migration gives an existing one', () => {
    const migration = readFileSync(
      new URL('../../../../db/migrations/0058_governorate_directions.sql', import.meta.url),
      'utf8',
    );
    const migrated = [...migration.matchAll(/\('(\w+_gov_\w+)', '(\w+)'\)/g)].map((row) => `${row[1]} ${row[2]}`);
    const seeded = SEED_REGIONS.filter((region) => region.direction).map((region) => `${region.id} ${region.direction}`);
    expect(seeded.sort()).toEqual(migrated.sort());
    expect(SEED_REGIONS.filter((region) => region.level === 'governorate' && !region.direction)).toEqual([]);
    expect(SEED_REGIONS.filter((region) => region.level !== 'governorate' && region.direction)).toEqual([]);
  });
});
