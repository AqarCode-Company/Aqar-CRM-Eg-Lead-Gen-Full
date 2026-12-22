/**
 * Journey: proposal and quote generation.
 *
 * What a user does when they price a deal: open the quote builder, read the plan catalogue, and pull
 * the company the quote is for. Three reads, and they are the ones that matter for this journey:
 *
 *   1. GET  /api/db/website-pricing-public   the catalogue the quote builder renders, no token
 *   2. POST /api/db/website-pricing-admin    the editable plan behind it, authenticated
 *   3. POST /api/db/companies-page           the company the proposal is prepared for
 *
 * The document itself - the quote arithmetic and the proposal layout - is built in the browser by
 * `src/features/websites/pricing.ts` and `proposal.ts`, so its cost belongs to the browser budget in
 * `performance-and-seo`. What is measured here is the server work that feeds it.
 *
 *   TEST_TYPE=load VUS=20 k6 run loadtest/journeys/proposal-quote.js
 *
 * Budget: document, p50 500 ms, p95 1500 ms, p99 3000 ms, errors under 1%.
 */
import { check, sleep } from 'k6';
import { baseOptions, testType } from '../lib/shape.js';
import { thresholdsFor } from '../lib/thresholds.js';
import { handleSummaryFor } from '../lib/summary.js';
import { assertLocalTarget, authHeaders, callAction, publicPricing, THINK_SECONDS } from '../lib/session.js';

const JOURNEY = 'proposal-quote';

export const options = {
  ...baseOptions(),
  thresholds: thresholdsFor(JOURNEY, 'document', {
    abortOnError: (__ENV.TEST_TYPE || 'smoke') !== 'smoke',
  }),
};

export function setup() {
  assertLocalTarget();
  const catalogue = publicPricing(JOURNEY);
  if (catalogue.status !== 200) {
    throw new Error(`The quote catalogue failed before the run started: ${catalogue.status} ${catalogue.body}`);
  }
}

export default function () {
  const headers = authHeaders();

  const catalogue = publicPricing(JOURNEY);
  check(catalogue, {
    'quote catalogue answers 200': (r) => r.status === 200,
  });

  const plan = callAction('website-pricing-admin', {}, headers, JOURNEY);
  check(plan, {
    'pricing admin answers 200': (r) => r.status === 200,
  });

  // The company a proposal is prepared for: the same first page the picker shows.
  const company = callAction('companies-page', { pageSize: 25, page: 1 }, headers, JOURNEY);
  check(company, {
    'company picker answers 200': (r) => r.status === 200,
  });

  if (testType() === 'smoke') {
    check(plan, {
      'pricing admin returns plans': (r) => typeof r.body === 'string' && r.body.includes('plans'),
    });
  }

  sleep(THINK_SECONDS);
}

export function handleSummary(data) {
  return handleSummaryFor(data, JOURNEY);
}
