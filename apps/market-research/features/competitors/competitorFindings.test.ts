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

const detect = (input: { needs?: MarketNeed[]; pains?: MarketPain[]; coverage?: Array<{ capability: string; yes: number; partial: number; no: number; unknown: number; total: number; evidenceSourceIds?: string[] }> }) =>
  detectFindings({
    needs: input.needs ?? [],
    pains: input.pains ?? [],
    coverage: input.coverage ?? [],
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

  it('links a capability opportunity only to the source records behind its aggregate', () => {
    const findings = detect({ coverage: [{ capability: 'online-payment', yes: 0, partial: 1, no: 4, unknown: 2, total: 7, evidenceSourceIds: ['evidence-a', 'evidence-b', 'evidence-a'] }] });
    expect(findings.map((finding) => finding.evidenceSourceIds)).toEqual([['evidence-a', 'evidence-b']]);
  });

  it('does not create an aggregate capability opportunity without traceable source records', () => {
    const findings = detect({ coverage: [{ capability: 'online-payment', yes: 0, partial: 0, no: 4, unknown: 2, total: 6 }] });
    expect(findings).toEqual([]);
  });

  it('links nothing when the record was typed in by hand and names no source', () => {
    const gaps = detect({ needs: [need(null)] });
    const costs = detect({ pains: [pain(null)] });
    expect(gaps.map((finding) => finding.evidenceSourceIds)).toEqual([[]]);
    expect(costs.map((finding) => finding.evidenceSourceIds)).toEqual([[]]);
  });
});
