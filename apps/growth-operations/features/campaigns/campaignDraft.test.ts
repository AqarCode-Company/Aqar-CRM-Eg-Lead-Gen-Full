import { describe, expect, it } from 'vitest';
import { campaignErrorText } from './campaignCopy';
import { campaignFormOf, listEdits, targetReach } from './campaignDraft';

describe('a campaign target', () => {
  const company = { email: 'info@hotel.example', phone: '+201001234567' };

  it('carries the address its channel uses', () => {
    expect(targetReach(['email', 'whatsapp'], company)).toEqual({ channel: 'email', address: company.email });
    expect(targetReach(['whatsapp', 'call'], { ...company, email: 'no address' })).toEqual({ channel: 'whatsapp', address: company.phone });
    expect(targetReach([], { email: null, phone: null })).toEqual({ channel: 'email', address: null });
  });
});

describe('opening a saved draft', () => {
  it('gives the composer back what was saved', () => {
    const form = campaignFormOf({
      campaign: {
        id: 'c1', name: 'الشتاء', status: 'draft', country_code: 'SA',
        icp: { minTier: 'A', offer: { percent: 10, rationale: 'موسم' } },
        settings: { steadyDailyCap: 7 },
      },
      steps: [{ channel: 'whatsapp', register: 'formal', subject: null, body: 'أهلا', wait_days: 5 }],
      targets: [{ company_id: 'a' }, { company_id: null }],
    });
    expect(form).toMatchObject({
      name: 'الشتاء', countryCode: 'SA', offer: { percent: 10, rationale: 'موسم', sourceIds: [] }, targetIds: ['a'],
      steps: [{ channel: 'whatsapp', register: 'formal', subject: '', body: 'أهلا', waitDays: 5 }],
    });
    expect(form.profile.minTier).toBe('A');
    expect(form.profile).not.toHaveProperty('offer');
    expect(form.settings.steadyDailyCap).toBe(7);
    expect(form.settings.windowStart).toBeTruthy();
  });

  it('gives back the market and place its audience was drawn from, and none for an older draft', () => {
    const base = { steps: [], targets: [] };
    const scoped = campaignFormOf({
      ...base,
      campaign: { id: 'c2', name: 'n', status: 'draft', country_code: 'EG', icp: { scope: { market: 'hotels', place: 'eg:north' } }, settings: {} },
    });
    expect(scoped.scope).toEqual({ market: 'hotels', place: 'eg:north' });
    expect(scoped.profile).not.toHaveProperty('scope');
    const older = campaignFormOf({ ...base, campaign: { id: 'c3', name: 'n', status: 'draft', country_code: 'EG', icp: {}, settings: {} } });
    expect(older.scope).toEqual({ market: '', place: '' });
  });

  it('rebuilds the hand edits, so the list on screen is the stored one', () => {
    const { added, removed } = listEdits(['a', 'b'], ['b', 'c']);
    expect([...added]).toEqual(['b', 'c']);
    expect([...removed]).toEqual(['a']);
  });
});

it('says a server refusal in the reader language', () => {
  const error = Object.assign(new Error('Step 1 has no text.'), { code: 'empty_body' });
  expect(campaignErrorText(error, 'ar', 'x')).toContain('نص');
  expect(campaignErrorText(error, 'en', 'x')).toContain('needs text');
});
