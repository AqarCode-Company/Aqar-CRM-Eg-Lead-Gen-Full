import { describe, expect, it } from 'vitest';
import { followUpAction, laterContactAt, ownsPendingFollowUpSummary, pickPrimaryCurrency, workspaceCreateFields } from './integrity';

/**
 * Each case below is a defect a review found in the data layer, written as the rule that stops it.
 * The data layer calls these helpers directly, so a regression in a rule fails here first.
 */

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

describe('ownsPendingFollowUpSummary', () => {
  const dueAt = new Date('2026-12-10T12:00:00.000Z');
  const input = {
    activityNextAction: 'Confirm budget',
    activityDueAt: dueAt,
    companyNextAction: 'Confirm budget',
    companyNextActionDueAt: dueAt,
    hasOtherPendingFollowUp: false,
  };

  it('clears only the summary and due date owned by the completed follow-up', () => {
    expect(ownsPendingFollowUpSummary(input)).toBe(true);
  });

  it('preserves the summary when another follow-up is pending', () => {
    expect(ownsPendingFollowUpSummary({ ...input, hasOtherPendingFollowUp: true })).toBe(false);
  });

  it('preserves a summary owned by a different activity', () => {
    expect(ownsPendingFollowUpSummary({ ...input, companyNextAction: 'Call buyer' })).toBe(false);
  });
});

describe('followUpAction', () => {
  it('uses the scheduled summary when the new follow-up has no next step', () => {
    const summary = 'x'.repeat(350);
    expect(followUpAction({ nextStep: null, summary })).toBe(summary.slice(0, 300));
  });

  it('preserves an explicit next step for a manually created activity', () => {
    expect(followUpAction({ nextStep: 'Call buyer', summary: 'Meeting' })).toBe('Call buyer');
  });
});
