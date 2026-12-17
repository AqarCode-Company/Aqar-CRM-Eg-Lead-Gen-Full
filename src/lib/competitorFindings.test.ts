import { describe, expect, it } from 'vitest';
import { detectFindings, newCandidatesOnly } from './competitorFindings';
import type { CompetitorFinding, MarketNeed, MarketPain } from '../types/competitor';

const need = (over: Partial<MarketNeed> = {}): MarketNeed => ({
  id: 'need-1',
  need: 'موقع بحجز فعلي ودفع إلكتروني',
  requestedBy: 'مستثمر',
  evidenceQuote: 'طلب منصة متكاملة',
  coveredBy: 'Egypt Code، Kemetova',
  gap: 'مفيش عرض مصري بسعر أقل',
  severity: 'high',
  status: 'open',
  ...over,
});

const pain = (over: Partial<MarketPain> = {}): MarketPain => ({
  id: 'pain-1',
  pain: 'الحجز المزدوج',
  quote: 'بنخسر حجوزات',
  sourceType: 'reddit',
  occurrences: 3,
  costImpact: 'خسارة حجوزات',
  ourAnswer: 'مدير قنوات',
  ...over,
});

describe('finding detection', () => {
  it('flags a need whose coverage names none of the competitors on record', () => {
    const findings = detectFindings({
      needs: [need({ coveredBy: 'شركة غير معروفة' })],
      pains: [],
      coverage: [],
      competitorNames: ['D-Eclare', 'Diafa PMS'],
    });
    expect(findings).toHaveLength(1);
    expect(findings[0].kind).toBe('gap');
    expect(findings[0].confidence).toBe('high');
    expect(findings[0].detail).toContain('الفجوة');
  });

  it('leaves a need alone when a recorded competitor is named as covering it', () => {
    const findings = detectFindings({
      needs: [need()],
      pains: [],
      coverage: [],
      competitorNames: ['Egypt Code', 'Diafa PMS'],
    });
    expect(findings).toHaveLength(0);
  });

  it('rates a capability nobody offers higher than one two competitors offer', () => {
    const findings = detectFindings({
      needs: [],
      pains: [],
      coverage: [
        { capability: 'channelManager', yes: 0, partial: 0, no: 20, unknown: 6, total: 26 },
        { capability: 'mobileApp', yes: 1, partial: 1, no: 10, unknown: 14, total: 26 },
        { capability: 'pms', yes: 12, partial: 4, no: 2, unknown: 8, total: 26 },
      ],
      competitorNames: [],
    });
    expect(findings.map((finding) => finding.signature)).toEqual([
      'capability:channelManager',
      'capability:mobileApp',
    ]);
    expect(findings[0].confidence).toBe('high');
    expect(findings[1].confidence).toBe('medium');
  });

  it('only reports a pain that states a cost and repeats', () => {
    const findings = detectFindings({
      needs: [],
      pains: [pain(), pain({ id: 'pain-2', occurrences: 1 }), pain({ id: 'pain-3', costImpact: null })],
      coverage: [],
      competitorNames: [],
    });
    expect(findings).toHaveLength(1);
    expect(findings[0].kind).toBe('pain');
    expect(findings[0].confidence).toBe('high');
  });

  it('does not resurface a finding that already exists, so a second run adds nothing', () => {
    const candidate = detectFindings({
      needs: [],
      pains: [pain()],
      coverage: [],
      competitorNames: [],
    });
    const existing = [
      { id: 'f1', ownerId: 'ws', kind: 'pain', title: pain().pain, detail: null, competitorId: null, companyId: null, suggestedService: null, evidenceSourceIds: [], confidence: 'high', status: 'rejected', convertedOpportunityId: null, reviewedAt: null, createdAt: null } as CompetitorFinding,
    ];
    expect(newCandidatesOnly(candidate, existing)).toHaveLength(0);
  });
});
