/**
 * Journey: the dashboard read.
 *
 * What a user does when they sign in and the overview loads. This is the heaviest read in the
 * product: `runDashboard` issues nine measured statements through `Promise.all` on the pool, after
 * the workspace upsert, so one read can hold all four connections of an instance. If any endpoint
 * sets the capacity ceiling, it is this one.
 *
 *   TEST_TYPE=load VUS=20 k6 run tests/load/journeys/dashboard-read.js
 *
 * Budget: interactive read, p50 250 ms, p95 800 ms, p99 1500 ms, errors under 0.5%.
 */
import { check, sleep } from 'k6';
import { baseOptions, testType } from '../lib/shape.js';
import { thresholdsFor } from '../lib/thresholds.js';
import { handleSummaryFor } from '../lib/summary.js';
import { assertLocalTarget, authHeaders, callAction, THINK_SECONDS } from '../lib/session.js';

const JOURNEY = 'dashboard-read';

export const options = {
  ...baseOptions(),
  thresholds: thresholdsFor(JOURNEY, 'interactive-read', {
    abortOnError: (__ENV.TEST_TYPE || 'smoke') !== 'smoke',
  }),
};

export function setup() {
  assertLocalTarget();
  // The dashboard is a read, but a first request in a fresh workspace is also the write that
  // creates it. Warm that once so the run measures reads rather than a one-off upsert.
  const res = callAction('dashboard', {}, authHeaders(), JOURNEY);
  if (res.status !== 200) {
    throw new Error(`The dashboard read failed before the run started: ${res.status} ${res.body}`);
  }
}

export default function () {
  const res = callAction('dashboard', {}, authHeaders(), JOURNEY);
  check(res, {
    'dashboard answers 200': (r) => r.status === 200,
  });
  // A load run discards response bodies to keep the generator cheap, so the shape is only asserted
  // when there is a body to read. Smoke is where a wrong answer is caught; load is where it is timed.
  if (testType() === 'smoke') {
    check(res, {
      'dashboard body carries the summary': (r) => typeof r.body === 'string' && r.body.includes('totalCompanies'),
    });
  }
  // A person does not refresh the dashboard as fast as the loop can. Without this pause the run
  // measures the generator, and every capacity number derived from it is too optimistic.
  sleep(THINK_SECONDS);
}

export function handleSummary(data) {
  return handleSummaryFor(data, JOURNEY);
}
