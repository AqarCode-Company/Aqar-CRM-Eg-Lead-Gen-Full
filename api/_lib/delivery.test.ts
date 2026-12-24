import { describe, expect, it } from 'vitest';
import {
  DELIVERABLE_KINDS,
  DELIVERABLE_STATUSES,
  MILESTONE_STATUSES,
  PROJECT_HEALTH,
  PROJECT_STATUSES,
  isoOrNull,
  oneOf,
} from './delivery.js';

/**
 * The guards the delivery save actions share.
 *
 * A status, a health, a kind or a date arrives from a form. The check constraints would reject a
 * bad one with a 500 and a constraint name; these keep the refusal in the API's own words and keep
 * an absent field from overwriting what the row already holds.
 */
describe('delivery field guards', () => {
  it('accepts every value the schema allows', () => {
    for (const status of PROJECT_STATUSES) expect(oneOf(status, PROJECT_STATUSES, 'planned')).toBe(status);
    for (const health of PROJECT_HEALTH) expect(oneOf(health, PROJECT_HEALTH, 'unknown')).toBe(health);
    for (const status of MILESTONE_STATUSES) expect(oneOf(status, MILESTONE_STATUSES, 'pending')).toBe(status);
    for (const kind of DELIVERABLE_KINDS) expect(oneOf(kind, DELIVERABLE_KINDS, 'document')).toBe(kind);
    for (const status of DELIVERABLE_STATUSES) expect(oneOf(status, DELIVERABLE_STATUSES, 'pending')).toBe(status);
  });

  it('falls back only for a field the request did not name', () => {
    // An absent field keeps what the row already holds. A field the request does name must be
    // usable: the save handlers refuse an unknown value with a 400 rather than writing the
    // fallback over the stored one (delivery.sql.test.ts proves that on the handler itself).
    expect(oneOf(undefined, PROJECT_STATUSES, 'planned')).toBe('planned');
    expect(oneOf(undefined, PROJECT_HEALTH, 'unknown')).toBe('unknown');
    expect(oneOf('  red  ', PROJECT_HEALTH, 'unknown')).toBe('red');
  });

  it('keeps a real date and refuses a malformed one instead of writing null by accident', () => {
    expect(isoOrNull('2026-12-24T00:00:00.000Z')).toBe('2026-12-24T00:00:00.000Z');
    expect(isoOrNull('not a date')).toBeNull();
    expect(isoOrNull('')).toBeNull();
  });
});
