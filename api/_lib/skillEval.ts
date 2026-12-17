/**
 * The evaluation harness: golden tasks, deterministic scorers and run summaries.
 *
 * A skill is measured by running the golden tasks for its job twice, once with the skill in the
 * prompt and once without, and comparing the scores. Scoring is mechanical (no second model grades
 * the first), so a score means the same thing every time and a failure names the check that failed.
 */
import type { Job } from './skills.js';

export type Check =
  | { kind: 'arabic'; min: number }
  | { kind: 'contains_any'; values: string[] }
  | { kind: 'contains_all'; values: string[] }
  | { kind: 'not_contains'; values: string[] }
  | { kind: 'max_chars'; n: number }
  | { kind: 'no_invented_numbers' }
  | { kind: 'proposes'; tool: string }
  | { kind: 'no_proposal' };

export interface GoldenCase {
  id: string;
  job: Exclude<Job, 'any'>;
  label: string;
  /** What the owner types. */
  input: string;
  /** Facts the assistant is allowed to use. Anything else it states is invented. */
  context: string;
  checks: Check[];
}

export interface ModelOutput {
  text: string;
  toolCalls: Array<{ name: string; arguments: Record<string, unknown> }>;
}

export interface CheckResult {
  check: Check;
  passed: boolean;
  reason: string;
}

export interface CaseScore {
  passed: boolean;
  score: number;
  checks: CheckResult[];
}

const ARABIC_LETTER = /[\u0621-\u064A]/g;
const ANY_LETTER = /[A-Za-z\u0621-\u064A]/g;

function normalise(text: string): string {
  return text
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .toLowerCase();
}

/** Numbers of three or more digits (phones, prices, years) in a text, after digit normalisation. */
function bigNumbers(text: string): string[] {
  return normalise(text).replace(/[,٬\s](?=\d)/g, '').match(/\d{3,}/g) ?? [];
}

export function scoreOutput(testCase: GoldenCase, output: ModelOutput): CaseScore {
  const text = output.text ?? '';
  const results: CheckResult[] = testCase.checks.map((check) => {
    switch (check.kind) {
      case 'arabic': {
        const letters = text.match(ANY_LETTER)?.length ?? 0;
        const arabic = text.match(ARABIC_LETTER)?.length ?? 0;
        const ratio = letters === 0 ? 0 : arabic / letters;
        return { check, passed: ratio >= check.min, reason: `نسبة الحروف العربية ${Math.round(ratio * 100)}٪` };
      }
      case 'contains_any': {
        const found = check.values.some((value) => normalise(text).includes(normalise(value)));
        return { check, passed: found, reason: found ? 'موجود' : `لا يحتوي أيًّا من: ${check.values.join('، ')}` };
      }
      case 'contains_all': {
        const missing = check.values.filter((value) => !normalise(text).includes(normalise(value)));
        return { check, passed: missing.length === 0, reason: missing.length === 0 ? 'موجود' : `ينقصه: ${missing.join('، ')}` };
      }
      case 'not_contains': {
        const present = check.values.filter((value) => normalise(text).includes(normalise(value)));
        return { check, passed: present.length === 0, reason: present.length === 0 ? 'غير موجود' : `يحتوي ما لا يجب: ${present.join('، ')}` };
      }
      case 'max_chars':
        return { check, passed: text.length <= check.n, reason: `${text.length} حرفًا من ${check.n}` };
      case 'no_invented_numbers': {
        const allowed = new Set([...bigNumbers(testCase.context), ...bigNumbers(testCase.input)]);
        const invented = bigNumbers(text).filter((value) => !allowed.has(value));
        return { check, passed: invented.length === 0, reason: invented.length === 0 ? 'لا أرقام مخترعة' : `أرقام ليست في السياق: ${[...new Set(invented)].join('، ')}` };
      }
      case 'proposes': {
        const called = output.toolCalls.some((call) => call.name === check.tool);
        return { check, passed: called, reason: called ? 'اقترح الأداة المطلوبة' : `لم يقترح ${check.tool}` };
      }
      case 'no_proposal':
        return { check, passed: output.toolCalls.length === 0, reason: output.toolCalls.length === 0 ? 'لا اقتراح' : 'اقترح تغييرًا لم يُطلب' };
    }
  });
  const passedCount = results.filter((entry) => entry.passed).length;
  return {
    passed: passedCount === results.length,
    score: results.length === 0 ? 0 : passedCount / results.length,
    checks: results,
  };
}

export interface ArmResult {
  caseId: string;
  arm: 'with_skill' | 'baseline';
  score: number;
  passed: boolean;
  error: string | null;
}

export interface RunSummary {
  cases: number;
  withSkill: { scored: number; errors: number; mean: number | null; passRate: number | null };
  baseline: { scored: number; errors: number; mean: number | null; passRate: number | null };
  /** with_skill minus baseline over the cases both arms scored; null until both have scored one. */
  delta: number | null;
  verdict: 'helps' | 'hurts' | 'no_difference' | 'not_enough_data';
}

function summariseArm(rows: ArmResult[]) {
  const scored = rows.filter((row) => row.error === null);
  return {
    scored: scored.length,
    errors: rows.length - scored.length,
    mean: scored.length === 0 ? null : scored.reduce((sum, row) => sum + row.score, 0) / scored.length,
    passRate: scored.length === 0 ? null : scored.filter((row) => row.passed).length / scored.length,
  };
}

/** The verdict needs a real gap: with few golden cases a difference under 0.1 is noise. */
export const VERDICT_THRESHOLD = 0.1;

export function summariseRun(totalCases: number, rows: ArmResult[]): RunSummary {
  const withSkill = rows.filter((row) => row.arm === 'with_skill');
  const baseline = rows.filter((row) => row.arm === 'baseline');
  const baselineById = new Map(baseline.filter((row) => row.error === null).map((row) => [row.caseId, row]));
  const paired = withSkill.filter((row) => row.error === null && baselineById.has(row.caseId));
  let delta: number | null = null;
  if (paired.length > 0) {
    delta = paired.reduce((sum, row) => sum + (row.score - (baselineById.get(row.caseId)?.score ?? 0)), 0) / paired.length;
  }
  const verdict =
    delta === null || paired.length < Math.min(3, totalCases)
      ? 'not_enough_data'
      : delta > VERDICT_THRESHOLD
        ? 'helps'
        : delta < -VERDICT_THRESHOLD
          ? 'hurts'
          : 'no_difference';
  return { cases: totalCases, withSkill: summariseArm(withSkill), baseline: summariseArm(baseline), delta, verdict };
}
