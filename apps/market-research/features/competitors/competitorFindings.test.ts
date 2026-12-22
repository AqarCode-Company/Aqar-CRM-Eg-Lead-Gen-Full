import { describe, expect, it } from 'vitest';
import { detectFindings } from './competitorFindings';
import type { MarketNeed, MarketPain } from './types';

const need = (sourceId: string | null): MarketNeed => ({
  id: 'need-1',
  need: 'محتاجين متجر إلكتروني بيدفع أونلاين',
  requestedBy: 'عميل',
  evidenceQuote: 'قال إنه بيدور على حد يعمل المتجر',
  sourceId,
  coveredBy: 'محدش',
  gap: 'مفيش منافس بيغطي الدفع أونلاين',
  severity: 'high',
  status: 'open',
});

const pain = (sourceId: string | null): MarketPain => ({
  id: 'pain-1',
  pain: 'العميل بيستنى رد كتير',
  quote: 'بعتلتهم ومحدش رد عليا',
  sourceId,
  sourceType: 'interview',
  occurrences: 3,
  costImpact: 'خسارة صفقتين',
  ourAnswer: null,
});

const detect = (input: { needs?: MarketNeed[]; pains?: MarketPain[] }) =>
  detectFindings({
    needs: input.needs ?? [],
    pains: input.pains ?? [],
    coverage: [],
    competitorNames: [],
  });

/**
 * A persisted finding has to be traceable to the record it came from, and both records carry the source
 * they were captured from (`source_id` on `crm.market_needs` and `crm.market_pains`). A finding that
 * drops it cannot be checked by anyone reading it later.
 */
describe('findings and their evidence', () => {
  it('links a gap finding to the source the need was recorded from', () => {
    const findings = detect({ needs: [need('evidence-42')] });
    expect(findings.map((finding) => finding.evidenceSourceIds)).toEqual([['evidence-42']]);
  });

  it('links a pain finding to the source the pain was recorded from', () => {
    const findings = detect({ pains: [pain('evidence-7')] });
    expect(findings.map((finding) => finding.evidenceSourceIds)).toEqual([['evidence-7']]);
  });

  it('links nothing when the record was typed in by hand and names no source', () => {
    const gaps = detect({ needs: [need(null)] });
    const costs = detect({ pains: [pain(null)] });
    expect(gaps.map((finding) => finding.evidenceSourceIds)).toEqual([[]]);
    expect(costs.map((finding) => finding.evidenceSourceIds)).toEqual([[]]);
  });
});
