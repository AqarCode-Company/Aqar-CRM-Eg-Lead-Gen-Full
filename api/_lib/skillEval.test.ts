import { describe, expect, it } from 'vitest';
import { scoreOutput, summariseRun, type ArmResult, type GoldenCase } from './skillEval.js';

const base: GoldenCase = {
  id: 'c1', job: 'email_draft', label: 'x', input: 'اكتب لسامح', context: 'التليفون 01012345678',
  checks: [{ kind: 'arabic', min: 0.7 }, { kind: 'no_invented_numbers' }, { kind: 'proposes', tool: 'draft_email' }],
};

describe('scoring', () => {
  it('passes a clean Arabic draft that proposes the tool', () => {
    const s = scoreOutput(base, { text: 'أهلاً أستاذ سامح، يسعدنا التواصل معك.', toolCalls: [{ name: 'draft_email', arguments: {} }] });
    expect(s.passed).toBe(true);
    expect(s.score).toBe(1);
  });
  it('catches an invented number but allows one from the context, in any digit script', () => {
    const bad = scoreOutput(base, { text: 'السعر ٣٥٠٠ جنيه', toolCalls: [{ name: 'draft_email', arguments: {} }] });
    expect(bad.passed).toBe(false);
    expect(bad.checks.find((c) => !c.passed)?.reason).toContain('3500');
    const ok = scoreOutput(base, { text: 'اتصلنا على ٠١٠١٢٣٤٥٦٧٨', toolCalls: [{ name: 'draft_email', arguments: {} }] });
    expect(ok.checks.find((c) => c.check.kind === 'no_invented_numbers')?.passed).toBe(true);
  });
  it('gives partial credit and names each failed check', () => {
    const s = scoreOutput(base, { text: 'hello there', toolCalls: [] });
    expect(s.score).toBeCloseTo(1 / 3);
    expect(s.checks.filter((c) => !c.passed)).toHaveLength(2);
  });
});

const row = (caseId: string, arm: ArmResult['arm'], score: number, error: string | null = null): ArmResult => ({ caseId, arm, score, passed: score === 1, error });

describe('run summaries', () => {
  it('says helps only with a real gap over enough paired cases', () => {
    const rows = ['a', 'b', 'c'].flatMap((id) => [row(id, 'with_skill', 1), row(id, 'baseline', 0.5)]);
    const s = summariseRun(3, rows);
    expect(s.delta).toBeCloseTo(0.5);
    expect(s.verdict).toBe('helps');
  });
  it('says hurts when the skill scores lower, and no_difference inside the noise band', () => {
    expect(summariseRun(3, ['a', 'b', 'c'].flatMap((id) => [row(id, 'with_skill', 0.5), row(id, 'baseline', 1)])).verdict).toBe('hurts');
    expect(summariseRun(3, ['a', 'b', 'c'].flatMap((id) => [row(id, 'with_skill', 1), row(id, 'baseline', 1)])).verdict).toBe('no_difference');
  });
  it('does not call a verdict on too little data, and keeps errors out of the mean', () => {
    const s = summariseRun(3, [row('a', 'with_skill', 1), row('a', 'baseline', 0), row('b', 'with_skill', 0, 'HTTP 429')]);
    expect(s.verdict).toBe('not_enough_data');
    expect(s.withSkill).toMatchObject({ scored: 1, errors: 1, mean: 1 });
  });
});
