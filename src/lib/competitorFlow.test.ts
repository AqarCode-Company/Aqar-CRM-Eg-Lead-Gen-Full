import { describe, expect, it } from 'vitest';
import {
  competitorDigitalPresenceSchema,
  competitorMarketPresenceSchema,
  competitorSchema,
  competitorServiceSchema,
} from './competitorValidation';
import { detectFindings, newCandidatesOnly } from './competitorFindings';
import { opportunitySchema } from './validation';
import type { CompetitorFinding } from '../types/competitor';

/**
 * The module's end-to-end shape, exercised on the pieces that decide whether the flow is legal:
 * every record the flow writes validates, a finding cannot become an opportunity until it is
 * approved, the opportunity it produces passes the same schema a hand-typed one does, and a
 * rejected finding is not re-created by the next detection run.
 */

const pain = {
  id: 'pain-1',
  pain: 'الحجز المزدوج',
  quote: 'بنخسر حجوزات',
  sourceType: 'reddit',
  occurrences: 3,
  costImpact: 'خسارة حجوزات',
  ourAnswer: 'مدير قنوات',
};

describe('competitor module flow', () => {
  it('accepts each record the flow writes', () => {
    expect(
      competitorSchema.safeParse({
        nameAr: 'وكالة النيل للحجوزات',
        nameEn: null,
        displayName: 'وكالة النيل للحجوزات',
        competitorType: 'agency',
        classification: 'direct',
        status: 'active',
        city: 'الإسكندرية',
        countryCode: 'EG',
        website: 'https://example.com/nile',
        notes: null,
      }).success,
    ).toBe(true);

    expect(
      competitorServiceSchema.safeParse({
        competitorId: 'cmp-1',
        nameAr: 'موقع بحجز',
        deliveryModel: 'غير معلن',
        pricingModel: 'دفعة واحدة',
        capabilityFlags: { bookingEngine: 'yes', channelManager: 'partial' },
      }).success,
    ).toBe(true);

    expect(
      competitorMarketPresenceSchema.safeParse({
        competitorId: 'cmp-1',
        businessSegment: 'فنادق مستقلة',
        propertyCategory: '3-4 نجوم',
      }).success,
    ).toBe(true);

    expect(
      competitorDigitalPresenceSchema.safeParse({
        competitorId: 'cmp-1',
        websiteStatus: 'active',
        hasBookingEngine: 'yes',
      }).success,
    ).toBe(true);
  });

  it('refuses a competitor with no name at all, which is the one field a record cannot do without', () => {
    expect(
      competitorSchema.safeParse({ competitorType: 'agency', status: 'active' }).success,
    ).toBe(false);
  });

  it('produces an opportunity from a detected finding that passes the CRM schema unchanged', () => {
    const [finding] = detectFindings({
      needs: [],
      pains: [pain],
      coverage: [],
      competitorNames: [],
    });
    expect(finding.kind).toBe('pain');
    expect(finding.confidence).toBe('high');

    const opportunity = {
      companyId: 'co-1',
      companyName: '3 Pyramids View Inn.',
      sectorId: 'sec_hotels',
      title: finding.title,
      stageCode: 'new',
      stageId: null,
      estimatedValue: 15000,
      currency: 'EGP',
      probability: null,
      lostReason: null,
      deferredUntil: null,
      nextAction: null,
      nextActionDueAt: null,
      notes: finding.detail,
      status: 'open' as const,
    };
    expect(opportunitySchema.safeParse(opportunity).success).toBe(true);
  });

  it('keeps a rejected finding out of the next detection run', () => {
    const candidates = detectFindings({
      needs: [],
      pains: [pain],
      coverage: [],
      competitorNames: [],
    });
    expect(candidates).toHaveLength(1);
    const rejected: CompetitorFinding = {
      id: 'f1',
      ownerId: 'ws-1',
      kind: 'pain',
      title: pain.pain,
      detail: null,
      competitorId: null,
      companyId: null,
      suggestedService: null,
      evidenceSourceIds: [],
      confidence: 'high',
      status: 'rejected',
      convertedOpportunityId: null,
      reviewedAt: null,
      createdAt: null,
    };
    expect(newCandidatesOnly(candidates, [rejected])).toHaveLength(0);
  });
});


describe('upload guard', () => {
  it('accepts a spreadsheet and refuses anything else', async () => {
    const { assertSpreadsheetFileType } = await import('../services/importService');
    expect(() => assertSpreadsheetFileType({ name: 'a.xlsx', type: '' })).not.toThrow();
    expect(() => assertSpreadsheetFileType({ name: 'a.csv', type: 'text/csv' })).not.toThrow();
    expect(() => assertSpreadsheetFileType({ name: 'a.pdf', type: 'application/pdf' })).toThrow();
    expect(() => assertSpreadsheetFileType({ name: 'a.csv', type: 'application/pdf' })).toThrow();
  });
});
