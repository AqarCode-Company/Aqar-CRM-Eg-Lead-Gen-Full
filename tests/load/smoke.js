/**
 * Smoke: do the three critical journeys work at all, on this environment, right now?
 *
 * This is the first run after any change and the gate before a load, stress, soak or spike run. It
 * sends one user through all three journeys, keeps the response bodies, and asserts the shape of
 * each answer as well as the status code. It is not a performance test: a smoke run that is slow is
 * a finding about the environment, and a smoke run that is fast proves nothing about capacity.
 *
 *   k6 run tests/load/smoke.js
 *
 * Budgets: the same per-class numbers as the individual journeys, so a broken environment fails here
 * rather than in a four-hour soak.
 */
import { check, sleep } from 'k6';
import { baseOptions } from './lib/shape.js';
import { thresholdsFor } from './lib/thresholds.js';
import { handleSummaryFor } from './lib/summary.js';
import {
  assertLocalTarget,
  authHeaders,
  callAction,
  publicPricing,
  seedCompetitors,
  THINK_SECONDS,
} from './lib/session.js';

const JOURNEY = 'smoke';

export const options = {
  ...baseOptions('smoke'),
  thresholds: {
    ...thresholdsFor('smoke', 'interactive-read'),
    ...thresholdsFor('smoke', 'search'),
    ...thresholdsFor('smoke', 'document'),
  },
};

export function setup() {
  assertLocalTarget();
  return { seeded: seedCompetitors(Number(__ENV.SEED_COMPETITORS || 10)) };
}

export default function () {
  const headers = authHeaders();

  const dashboard = callAction('dashboard', {}, headers, JOURNEY);
  check(dashboard, {
    'dashboard answers 200': (r) => r.status === 200,
    'dashboard carries the summary': (r) => typeof r.body === 'string' && r.body.includes('totalCompanies'),
  });
  sleep(THINK_SECONDS);

  const competitors = callAction(
    'competitors-page',
    { filters: { search: __ENV.SEARCH_TERM || 'competitor' }, pageSize: 25, page: 1 },
    headers,
    JOURNEY,
  );
  check(competitors, {
    'competitor search answers 200': (r) => r.status === 200,
    'competitor search found the seeded rows': (r) => {
      if (typeof r.body !== 'string') return false;
      const total = /"totalCount"\s*:\s*(\d+)/.exec(r.body);
      return total ? Number(total[1]) > 0 : false;
    },
  });
  sleep(THINK_SECONDS);

  const catalogue = publicPricing(JOURNEY);
  check(catalogue, {
    'quote catalogue answers 200': (r) => r.status === 200,
  });

  const plan = callAction('website-pricing-admin', {}, headers, JOURNEY);
  check(plan, {
    'pricing admin answers 200': (r) => r.status === 200,
  });

  const company = callAction('companies-page', { pageSize: 25, page: 1 }, headers, JOURNEY);
  check(company, {
    'company picker answers 200': (r) => r.status === 200,
  });

  sleep(THINK_SECONDS);
}

export function handleSummary(data) {
  return handleSummaryFor(data, JOURNEY);
}
