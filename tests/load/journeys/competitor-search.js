/**
 * Journey: the competitor search.
 *
 * What a user does on the market-research screens: type a term and read the page that comes back.
 * `runCompetitorsPage` issues a count and a page query against `crm.competitors`, and the search
 * predicate normalises five columns (`display_name`, `name_ar`, `name_en`, `search_text`, `city`)
 * with a leading wildcard, which no btree index can serve. That is the plan this journey exercises,
 * and the reason the search budget is looser than the interactive-read one.
 *
 *   TEST_TYPE=load VUS=20 k6 run tests/load/journeys/competitor-search.js
 *
 * Budget: search, p50 400 ms, p95 1000 ms, p99 2000 ms, errors under 1%.
 */
import { check, sleep } from 'k6';
import { baseOptions, testType } from '../lib/shape.js';
import { thresholdsFor } from '../lib/thresholds.js';
import { handleSummaryFor } from '../lib/summary.js';
import { assertLocalTarget, authHeaders, callAction, seedCompetitors, THINK_SECONDS } from '../lib/session.js';

const JOURNEY = 'competitor-search';
const TERM = __ENV.SEARCH_TERM || 'competitor';

export const options = {
  ...baseOptions(),
  thresholds: thresholdsFor(JOURNEY, 'search', {
    abortOnError: (__ENV.TEST_TYPE || 'smoke') !== 'smoke',
  }),
};

/**
 * Seed before the run, not during it. Forty competitors is enough for the search predicate to have
 * rows to walk and small enough that the seed is a second rather than a minute; the write action is
 * idempotent on the deterministic ids, so a second run does not grow the table.
 */
export function setup() {
  assertLocalTarget();
  return { seeded: seedCompetitors(Number(__ENV.SEED_COMPETITORS || 40)) };
}

export default function () {
  const res = callAction(
    'competitors-page',
    { filters: { search: TERM }, pageSize: 25, page: 1 },
    authHeaders(),
    JOURNEY,
  );
  check(res, {
    'competitor search answers 200': (r) => r.status === 200,
  });
  if (testType() === 'smoke') {
    check(res, {
      'competitor search returns a total': (r) => typeof r.body === 'string' && r.body.includes('totalCount'),
    });
  }
  sleep(THINK_SECONDS);
}

export function handleSummary(data) {
  return handleSummaryFor(data, JOURNEY);
}
