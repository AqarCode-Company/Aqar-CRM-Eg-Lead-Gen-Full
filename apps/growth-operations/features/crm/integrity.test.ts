import { describe, expect, it } from 'vitest';
import {
  dashboardRequestKey,
  laterContactAt,
  nextActionAfterCompletion,
  pickPrimaryCurrency,
  preserveUnresolvedReferences,
  workspaceCreateFields,
  type ReferenceIdSets,
} from './integrity';

/**
 * Each case below is a defect a review found in the data layer, written as the rule that stops it.
 * The helpers are pure and the data layer calls them directly, so a regression in the rule fails
 * here before it can lose a customer's field.
 */

describe('nextActionAfterCompletion', () => {
  it('keeps the next action a still-open follow-up owns', () => {
    // Completing A (no next step of its own) used to null the company pointer that B had set.
    const remaining = [
      { summary: 'Call the owner back', nextStep: 'Send the proposal', dueAt: new Date('2026-12-28T09:00:00Z'), occurredAt: null },
      { summary: 'Site visit', nextStep: 'Confirm the visit', dueAt: new Date('2027-01-04T09:00:00Z'), occurredAt: null },
    ];

    expect(nextActionAfterCompletion(remaining, null)).toEqual({
      nextAction: 'Send the proposal',
      nextActionDueAt: new Date('2026-12-28T09:00:00Z'),
    });
  });

  it('prefers the follow-up scheduled by the completion itself', () => {
    const remaining = [
      { summary: 'Call the owner back', nextStep: 'Send the proposal', dueAt: new Date('2026-12-28T09:00:00Z'), occurredAt: null },
    ];
    const scheduled = { summary: 'Book the demo', dueAt: new Date('2026-12-30T09:00:00Z') };

    expect(nextActionAfterCompletion(remaining, scheduled)).toEqual({
      nextAction: 'Book the demo',
      nextActionDueAt: new Date('2026-12-30T09:00:00Z'),
    });
  });

  it('clears the pointer only when nothing is left pending', () => {
    expect(nextActionAfterCompletion([], null)).toEqual({ nextAction: null, nextActionDueAt: null });
  });
});

describe('laterContactAt', () => {
  it('does not let a backdated activity move the contact date backwards', () => {
    const stored = new Date('2026-12-20T10:00:00Z');
    const backdated = new Date('2026-12-01T10:00:00Z');

    expect(laterContactAt(stored, backdated)).toEqual(stored);
  });

  it('advances the contact date for a later activity', () => {
    const stored = new Date('2026-12-20T10:00:00Z');
    const later = new Date('2026-12-22T10:00:00Z');

    expect(laterContactAt(stored, later)).toEqual(later);
  });

  it('uses the activity date when the company has never been contacted', () => {
    const candidate = new Date('2026-12-22T10:00:00Z');

    expect(laterContactAt(null, candidate)).toEqual(candidate);
  });
});

describe('preserveUnresolvedReferences', () => {
  const known: ReferenceIdSets = {
    sectorId: new Set(['sec_hotels']),
    countryId: new Set(['ctr_eg']),
    governorateId: new Set(['reg_gh']),
    cityId: new Set(['reg_mahalla']),
    areaId: new Set(['reg_area_1']),
  };

  it('carries an id the bundle could not resolve instead of clearing it', () => {
    const next = {
      sectorId: 'sec_hotels',
      countryId: 'ctr_eg',
      governorateId: null as string | null,
      cityId: null as string | null,
      areaId: null as string | null,
    };
    const prev = {
      sectorId: 'sec_hotels',
      countryId: 'ctr_eg',
      governorateId: 'reg_gh',
      cityId: 'reg_mahalla',
      areaId: 'reg_area_1',
    };

    // reg_mahalla and reg_area_1 are absent from the bundle, so the form could not show them.
    const unresolved: ReferenceIdSets = {
      ...known,
      governorateId: new Set(),
      cityId: new Set(),
      areaId: new Set(),
    };

    expect(preserveUnresolvedReferences(next, prev, unresolved)).toMatchObject({
      governorateId: 'reg_gh',
      cityId: 'reg_mahalla',
      areaId: 'reg_area_1',
    });
  });

  it('still allows a clear when the id was resolvable and the user removed it', () => {
    const next = { cityId: null as string | null };
    const prev = { cityId: 'reg_mahalla' };

    expect(preserveUnresolvedReferences(next, prev, known).cityId).toBeNull();
  });

  it('writes a new id over an unresolved one', () => {
    const next = { cityId: 'reg_alex' as string | null };
    const prev = { cityId: 'reg_mahalla' };

    expect(preserveUnresolvedReferences(next, prev, { ...known, cityId: new Set() }).cityId).toBe('reg_alex');
  });
});

describe('pickPrimaryCurrency', () => {
  it('labels the totals with the currency that most rows carry', () => {
    const rows = [
      { currency: 'EGP', count: 9 },
      { currency: 'SAR', count: 2 },
    ];

    expect(pickPrimaryCurrency(rows)).toBe('EGP');
  });

  it('falls back to EGP when no row states a currency', () => {
    expect(pickPrimaryCurrency([{ currency: null, count: 4 }])).toBe('EGP');
  });
});

describe('dashboardRequestKey', () => {
  it('does not share a reference-less request with a caller that loaded references', () => {
    expect(dashboardRequestKey('owner-1', 'ar', false)).not.toBe(dashboardRequestKey('owner-1', 'ar', true));
  });

  it('still shares identical requests', () => {
    expect(dashboardRequestKey('owner-1', 'ar', true)).toBe(dashboardRequestKey('owner-1', 'ar', true));
  });
});

describe('workspaceCreateFields', () => {
  it('does not invent an owner name from the email address', () => {
    // The invented fallback is what a second initializer wrote over the real display name.
    const fields = workspaceCreateFields({
      ownerId: 'owner-1',
      ownerEmail: 'mostafa@example.com',
      ownerName: '',
    });

    expect(fields.ownerName).toBe('');
  });

  it('keeps the name it is given', () => {
    const fields = workspaceCreateFields({
      ownerId: 'owner-1',
      ownerEmail: 'mostafa@example.com',
      ownerName: '  Mostafa Said  ',
    });

    expect(fields.ownerName).toBe('Mostafa Said');
  });
});
