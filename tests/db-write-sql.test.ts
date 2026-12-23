import { describe, expect, it } from 'vitest';
import { expectedAreaParent, setAssignmentSql } from '../api/_lib/writeSql';

/**
 * Two rules the generic write path has to get right, in SQL rather than in the client that called it.
 *
 * `last_contact_at` moves forward only. Two activity writes can read the same stored date before
 * either commits, so a client-side comparison loses the newer date whenever the older write lands
 * last. The comparison therefore belongs in the statement, against the row the transaction locks.
 *
 * An area hangs off a city in the code seed and off a governorate in the workspaces whose rows
 * predate those cities. Both are valid; a triple that matches neither is not.
 */
describe('last_contact_at only moves forward', () => {
  it('compares against the stored value inside the update, not in the caller', () => {
    expect(setAssignmentSql('companies', 'last_contact_at', 3)).toBe(
      'last_contact_at = greatest(coalesce(last_contact_at, $3), $3)',
    );
  });

  it('leaves every other column a plain assignment', () => {
    expect(setAssignmentSql('companies', 'updated_at', 4)).toBe('updated_at = $4');
    expect(setAssignmentSql('companies', 'next_action', 5)).toBe('next_action = $5');
    // The same column name on another table is not the contact date of a company.
    expect(setAssignmentSql('activities', 'last_contact_at', 6)).toBe('last_contact_at = $6');
  });
});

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
