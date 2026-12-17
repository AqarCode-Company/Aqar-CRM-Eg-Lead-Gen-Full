import { describe, expect, it } from 'vitest';
import {
  competitorCompanyLinkSchema,
  competitorCompareSchema,
  competitorDigitalPresenceSchema,
  competitorFindingSchema,
  competitorFindingUpdateSchema,
  competitorPricingObservationSchema,
  competitorSchema,
  competitorServiceSchema,
  competitorTechClaimSchema,
  evidenceSourceSchema,
} from './competitorValidation';

describe('competitor validation', () => {
  it('accepts a competitor named in Arabic only', () => {
    const parsed = competitorSchema.parse({ nameAr: 'شركة النيل للاستثمار' });
    expect(parsed.nameAr).toBe('شركة النيل للاستثمار');
    expect(parsed.status).toBe('active');
    expect(parsed.classification).toBe('direct');
  });

  it('accepts a competitor named in English only', () => {
    expect(competitorSchema.safeParse({ nameEn: 'Younex Solutions' }).success).toBe(true);
  });

  it('rejects a competitor with no name at all', () => {
    const result = competitorSchema.safeParse({ city: 'القاهرة' });
    expect(result.success).toBe(false);
  });

  it('rejects an unknown classification', () => {
    expect(competitorSchema.safeParse({ nameAr: 'أ', classification: 'frenemy' }).success).toBe(false);
  });

  it('treats a capability as tri-state plus unknown, never a boolean', () => {
    const base = { competitorId: 'svc-1' };
    expect(competitorDigitalPresenceSchema.parse(base).hasBookingEngine).toBe('unknown');
    expect(
      competitorDigitalPresenceSchema.safeParse({ ...base, hasBookingEngine: 'partial' }).success,
    ).toBe(true);
    expect(
      competitorDigitalPresenceSchema.safeParse({ ...base, hasBookingEngine: true }).success,
    ).toBe(false);
  });

  it('keeps a capability map on a service', () => {
    const parsed = competitorServiceSchema.parse({
      competitorId: 'svc-1',
      capabilityFlags: { bookingEngine: 'yes', channelManager: 'no' },
    });
    expect(parsed.capabilityFlags.bookingEngine).toBe('yes');
    expect(parsed.capabilityFlags.channelManager).toBe('no');
  });

  it('rejects a price range whose minimum exceeds its maximum', () => {
    const result = competitorPricingObservationSchema.safeParse({
      competitorId: 'c-1',
      amountMin: 26000,
      amountMax: 12000,
    });
    expect(result.success).toBe(false);
  });

  it('accepts an unpublished price with the raw text kept', () => {
    const parsed = competitorPricingObservationSchema.parse({
      competitorId: 'c-1',
      rawText: 'غير معلن',
      verificationStatus: 'unverified',
    });
    expect(parsed.rawText).toBe('غير معلن');
    expect(parsed.amountMin).toBeUndefined();
  });

  it('requires a source on a technology claim', () => {
    expect(competitorTechClaimSchema.safeParse({ competitorId: 'c-1', claim: 'uses X' }).success).toBe(false);
    expect(
      competitorTechClaimSchema.safeParse({
        competitorId: 'c-1',
        claim: 'uses X',
        sourceUrl: 'https://example.com/page',
      }).success,
    ).toBe(true);
  });

  it('requires a real url on an evidence source', () => {
    expect(evidenceSourceSchema.safeParse({ url: 'not a url' }).success).toBe(false);
    expect(evidenceSourceSchema.safeParse({ url: 'https://example.com/a' }).success).toBe(true);
  });

  it('refuses to mark a finding converted without the opportunity it became', () => {
    expect(competitorFindingUpdateSchema.safeParse({ status: 'converted' }).success).toBe(false);
    expect(
      competitorFindingUpdateSchema.safeParse({ status: 'converted', convertedOpportunityId: 'op-1' }).success,
    ).toBe(true);
  });

  it('defaults a new finding to gap and new', () => {
    const parsed = competitorFindingSchema.parse({ title: 'فجوة السعر' });
    expect(parsed.kind).toBe('gap');
    expect(parsed.status).toBe('new');
  });

  it('links a competitor to a company with a relationship type', () => {
    const parsed = competitorCompanyLinkSchema.parse({ competitorId: 'c-1', companyId: 'co-1' });
    expect(parsed.relationshipType).toBe('same_business');
  });

  it('compares between two and four competitors', () => {
    expect(competitorCompareSchema.safeParse({ ids: ['a'] }).success).toBe(false);
    expect(competitorCompareSchema.safeParse({ ids: ['a', 'b'] }).success).toBe(true);
    expect(competitorCompareSchema.safeParse({ ids: ['a', 'b', 'c', 'd', 'e'] }).success).toBe(false);
  });
});
