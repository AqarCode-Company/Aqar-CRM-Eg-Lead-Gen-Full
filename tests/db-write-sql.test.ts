import { describe, expect, it } from 'vitest';
import { expectedAreaParent } from '../api/_lib/writeSql';

/**
 * The parent an area must have, kept out of the query so it can be proved without a database.
 *
 * An area hangs off a city in the code seed and off a governorate in the workspaces whose rows
 * predate those cities. Both are valid; a triple that matches neither is not.
 */
describe('an area has two supported parents', () => {
  it('requires the city when one is selected', () => {
    expect(expectedAreaParent('eg_city_hurghada', 'eg_gov_red_sea')).toBe('eg_city_hurghada');
  });

  it('accepts the governorate when the workspace has no city row for the area', () => {
    expect(expectedAreaParent(null, 'eg_gov_red_sea')).toBe('eg_gov_red_sea');
  });

  it('has no answer when neither is selected', () => {
    expect(expectedAreaParent(null, null)).toBeNull();
  });
});
