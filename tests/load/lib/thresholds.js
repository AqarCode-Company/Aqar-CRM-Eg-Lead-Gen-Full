/**
 * The budget, as k6 thresholds.
 *
 * These numbers are the table in `.agents/skills/performance-and-capacity/SKILL.md` and the reason
 * a regression fails a run instead of being read and discussed. They are duplicated here on purpose
 * and kept in step by hand: a threshold that lives only in a document gates nothing, and a threshold
 * that drifts from the budget is worse than no threshold at all. When the budget moves, this file
 * moves in the same change.
 *
 * Every threshold is tagged with the journey it belongs to, so the sign-in request and the seeding
 * writes do not count against a journey's budget. `checks` is a global threshold: it is what makes
 * `check()` failures fail the run, because a check on its own only logs.
 */

export const BUDGETS = {
  // p50 / p95 / p99 in milliseconds, error rate as a fraction of requests.
  'interactive-read': { p50: 250, p95: 800, p99: 1500, errorRate: 0.005 },
  search: { p50: 400, p95: 1000, p99: 2000, errorRate: 0.01 },
  write: { p50: 300, p95: 800, p99: 1500, errorRate: 0.005 },
  document: { p50: 500, p95: 1500, p99: 3000, errorRate: 0.01 },
  session: { p50: 200, p95: 500, p99: 1000, errorRate: 0.001 },
  background: { p50: 500, p95: 2000, p99: 5000, errorRate: 0.02 },
};

/**
 * Thresholds for one journey.
 *
 * `abortOnFail` on the error rate is deliberate for load, stress and spike runs: once requests are
 * failing faster than the ceiling, more traffic measures nothing except how the system fails, and
 * the run should stop with the breaking point rather than grind on.
 */
export function thresholdsFor(journey, budgetName, { abortOnError = false } = {}) {
  const budget = BUDGETS[budgetName];
  if (!budget) throw new Error(`Unknown budget "${budgetName}".`);
  const duration = `http_req_duration{journey:${journey}}`;
  const failed = `http_req_failed{journey:${journey}}`;
  return {
    [`${duration}`]: [
      `p(50)<${budget.p50}`,
      `p(95)<${budget.p95}`,
      `p(99)<${budget.p99}`,
    ],
    [`${failed}`]: [
      abortOnError
        ? { threshold: `rate<${budget.errorRate}`, abortOnFail: true, delayAbortEval: '30s' }
        : `rate<${budget.errorRate}`,
    ],
    // A check failure is a wrong answer, not a slow one, and it must fail the run too.
    checks: ['rate>0.99'],
  };
}
