import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ICP,
  channelsFor,
  isInTargetList,
  parseGoogleSignals,
  scoreCompany,
  summariseTargets,
  type CompanySignals,
} from './icp';

function signals(overrides: Partial<CompanySignals> = {}): CompanySignals {
  return {
    propertyType: 'فندق',
    regionLabel: 'الغردقة',
    websiteStatus: 'active',
    hasWebsite: true,
    phoneUsable: true,
    email: null,
    googleRating: 4.2,
    reviewCount: 150,
    ...overrides,
  };
}

describe('the signals his data actually holds', () => {
  it('reads the Google rating and review count out of the import notes', () => {
    expect(parseGoogleSignals('Resort hotel · الموقع: https://x.example · تقييم Google: 4.2 (2921 مراجعة)')).toEqual({
      googleRating: 4.2,
      reviewCount: 2921,
    });
  });

  it('reads the wording the import screen writes, with a grouped review count', () => {
    expect(parseGoogleSignals('حالة الموقع: شغال\nGoogle: التقييم 4.6 (1,120 مراجعة)')).toEqual({
      googleRating: 4.6,
      reviewCount: 1120,
    });
    expect(parseGoogleSignals('Google: (35 مراجعة)')).toEqual({ googleRating: null, reviewCount: 35 });
  });

  it('returns nothing rather than a guess when the notes have no rating', () => {
    expect(parseGoogleSignals('فندق صغير')).toEqual({ googleRating: null, reviewCount: null });
    expect(parseGoogleSignals(null)).toEqual({ googleRating: null, reviewCount: null });
  });

  it('reaches by email first, then WhatsApp, then a call', () => {
    expect(channelsFor(signals({ email: 'a@b.example' }))).toEqual(['email', 'whatsapp', 'call']);
    expect(channelsFor(signals({ phoneUsable: false }))).toEqual([]);
  });
});

describe('scoring a company', () => {
  it('puts a hotel with a live site, a good rating and a phone in tier A', () => {
    const verdict = scoreCompany(signals());
    expect(verdict.tier).toBe('A');
    expect(verdict.excluded).toBe(false);
    expect(verdict.score).toBe(25 + 10 + 10 + 5 + 20);
    expect(verdict.channels).toContain('whatsapp');
  });

  it('rates an email above a phone, because it needs no one to dial', () => {
    const withEmail = scoreCompany(signals({ email: 'info@arayikresort.com' }));
    const withPhone = scoreCompany(signals());
    expect(withEmail.score - withPhone.score).toBe(5);
  });

  it('keeps a company outside the profile out of the list whatever its score', () => {
    const hostel = scoreCompany(signals({ propertyType: 'هوستل', googleRating: 4.9, email: 'x@y.example' }));
    expect(hostel.excluded).toBe(true);
    expect(hostel.tier).toBe('C');
    expect(isInTargetList(hostel)).toBe(false);
    expect(hostel.reasons[0]?.code).toBe('type_outside_profile');
  });

  it('never lists a company it cannot reach', () => {
    const unreachable = scoreCompany(signals({ phoneUsable: false, email: null }));
    expect(unreachable.excluded).toBe(true);
    expect(unreachable.channels).toEqual([]);
    expect(unreachable.reasons.some((reason) => reason.code === 'no_channel')).toBe(true);
  });

  it('counts a company that depends on the listing sites as worth a call', () => {
    const ota = scoreCompany(signals({ websiteStatus: 'ota_only', hasWebsite: false, googleRating: null, reviewCount: null }));
    expect(ota.reasons.some((reason) => reason.code === 'website_ota_only')).toBe(true);
    expect(ota.tier).toBe('B');
    // Worth more than the same company with a live site of its own, because it has no direct channel.
    const live = scoreCompany(signals({ websiteStatus: 'active', hasWebsite: true, googleRating: null, reviewCount: null }));
    expect(ota.score).toBeGreaterThan(live.score);
  });

  it('explains every point it gave', () => {
    const verdict = scoreCompany(signals());
    const total = verdict.reasons.reduce((sum, reason) => sum + reason.points, 0);
    expect(total).toBe(verdict.score);
  });

  it('honours a region list when the owner sets one', () => {
    const profile = { ...DEFAULT_ICP, regions: ['الغردقة'] };
    expect(scoreCompany(signals({ regionLabel: 'الغردقة' }), profile).excluded).toBe(false);
    expect(scoreCompany(signals({ regionLabel: 'دهب' }), profile).excluded).toBe(true);
  });

  it('honours a property-type list when the owner narrows it', () => {
    const profile = { ...DEFAULT_ICP, propertyTypes: ['منتجع'] };
    expect(scoreCompany(signals({ propertyType: 'فندق' }), profile).excluded).toBe(true);
    expect(scoreCompany(signals({ propertyType: 'منتجع' }), profile).excluded).toBe(false);
  });

  it('takes every type when the profile names none', () => {
    const profile = { ...DEFAULT_ICP, propertyTypes: [] };
    expect(scoreCompany(signals({ propertyType: 'شاليه' }), profile).excluded).toBe(false);
  });

  it('respects the tier floor the owner chose', () => {
    const weak = scoreCompany(signals({ googleRating: null, reviewCount: null, websiteStatus: 'none', hasWebsite: false }));
    expect(weak.tier).toBe('C');
    expect(isInTargetList(weak, DEFAULT_ICP)).toBe(false);
    expect(isInTargetList(weak, { ...DEFAULT_ICP, minTier: 'C' })).toBe(true);
  });
});

describe('the list summary', () => {
  it('counts the tiers and the reachable channels', () => {
    const summary = summariseTargets([
      scoreCompany(signals({ email: 'a@b.example' })),
      scoreCompany(signals()),
      scoreCompany(signals({ propertyType: 'هوستل' })),
    ]);
    expect(summary.inList).toBe(2);
    expect(summary.excluded).toBe(1);
    expect(summary.email).toBe(1);
    expect(summary.whatsapp).toBe(2);
  });
});
