import { normalizeArabicText } from '@aqar/shared-utils';
import type { CompetitorFinding, MarketNeed, MarketPain } from './types';

/**
 * Turns what the database already holds into candidate findings.
 *
 * Every rule is written out and none of them guesses: a need counts as uncovered only when the
 * sheet's own "covered by" column names none of the competitors on record, a capability counts as
 * thin only from the stored flags, and a pain counts only when its source states a cost. Each
 * candidate carries its evidence and a confidence, and it stays a suggestion until a person
 * approves it.
 */

export interface CapabilityCoverageRow {
  capability: string;
  yes: number;
  partial: number;
  no: number;
  unknown: number;
  total: number;
  /** Evidence records that substantiate the aggregate; absent means the aggregate is not traceable. */
  evidenceSourceIds?: string[];
}

export interface FindingCandidate {
  kind: CompetitorFinding['kind'];
  title: string;
  detail: string;
  confidence: CompetitorFinding['confidence'];
  evidenceSourceIds: string[];
  /** Stable identity for de-duplication: the same rule over the same record yields the same key. */
  signature: string;
}

const COVERAGE_WORDS = /مفيش|لا يوجد|محدش|none|nobody/iu;

export function detectFindings(input: {
  needs: MarketNeed[];
  pains: MarketPain[];
  coverage: CapabilityCoverageRow[];
  competitorNames: string[];
  /** Arabic labels captured at import, so a finding never shows a stored key. */
  capabilityLabels?: Record<string, string>;
}): FindingCandidate[] {
  const findings: FindingCandidate[] = [];
  const knownNames = input.competitorNames
    .map((name) => normalizeArabicText(name))
    .filter((name) => name.length >= 3);

  // Rule A: a need whose own "covered by" column names none of the competitors on record.
  for (const need of input.needs) {
    if (need.status !== 'open' || !need.gap) continue;
    const coveredBy = normalizeArabicText(need.coveredBy ?? '');
    const named = knownNames.some((name) => coveredBy.includes(name));
    if (named) continue;
    const explicit = COVERAGE_WORDS.test(need.gap) || COVERAGE_WORDS.test(need.coveredBy ?? '');
    findings.push({
      kind: 'gap',
      title: need.need,
      detail: [
        need.evidenceQuote ? `الدليل: ${need.evidenceQuote}` : null,
        `مين بيغطيه حاليًا حسب الكشف: ${need.coveredBy ?? 'غير مذكور'}`,
        `الفجوة: ${need.gap}`,
        'لا يوجد منافس من الدليل الحالي مذكور في خانة التغطية لهذا الاحتياج.',
      ]
        .filter(Boolean)
        .join('\n'),
      confidence: explicit ? 'high' : 'medium',
      // The need records the source it came from, so the finding can point at it. A need typed in by hand
      // has none, and an empty list is the honest answer there.
      evidenceSourceIds: need.sourceId ? [need.sourceId] : [],
      signature: `gap:${normalizeArabicText(need.need)}`,
    });
  }

  // Rule B: a capability almost nobody on record offers.
  for (const row of input.coverage) {
    if (row.total === 0) continue;
    const covered = row.yes + row.partial;
    if (covered > 2) continue;
    // Counts alone are not evidence. Until the coverage query returns the source records behind
    // these flags, do not persist an opportunity that appears evidence-linked but cannot be audited.
    const evidenceSourceIds = [...new Set((row.evidenceSourceIds ?? []).filter((id) => id.trim().length > 0))];
    if (evidenceSourceIds.length === 0) continue;
    const label = input.capabilityLabels?.[row.capability] ?? row.capability;
    findings.push({
      kind: 'opportunity',
      title: `فرصة: ${label} متوفر عند ${covered} من ${row.total}`,
      detail: [
        `متوفر: ${row.yes} · جزئي: ${row.partial} · غير متوفر: ${row.no} · غير معلن: ${row.unknown}`,
        'العدد محسوب من أعلام القدرات المسجلة لكل منافس، وليس من نص تسويقي.',
      ].join('\n'),
      confidence: covered === 0 ? 'high' : 'medium',
      evidenceSourceIds,
      signature: `capability:${row.capability}`,
    });
  }

  // Rule C: a pain whose source states what it costs.
  for (const pain of input.pains) {
    if (!pain.costImpact) continue;
    if (pain.occurrences < 2) continue;
    findings.push({
      kind: 'pain',
      title: pain.pain,
      detail: [
        pain.quote ? `بكلامهم: ${pain.quote}` : null,
        `التكرار: ${pain.occurrences}`,
        `التكلفة: ${pain.costImpact}`,
        pain.ourAnswer ? `رد AqarCode الحالي: ${pain.ourAnswer}` : null,
      ]
        .filter(Boolean)
        .join('\n'),
      confidence: pain.occurrences >= 3 ? 'high' : 'medium',
      evidenceSourceIds: pain.sourceId ? [pain.sourceId] : [],
      signature: `pain:${normalizeArabicText(pain.pain)}`,
    });
  }

  return findings;
}

/** Drops candidates whose rule has already produced a finding, so a second run adds nothing new. */
export function newCandidatesOnly(
  candidates: FindingCandidate[],
  existing: CompetitorFinding[],
): FindingCandidate[] {
  const seen = new Set(
    existing.map((finding) => `${finding.kind}:${normalizeArabicText(finding.title)}`),
  );
  return candidates.filter((candidate) => {
    const titleKey = `${candidate.kind}:${normalizeArabicText(candidate.title)}`;
    return !seen.has(titleKey) && !seen.has(candidate.signature);
  });
}
