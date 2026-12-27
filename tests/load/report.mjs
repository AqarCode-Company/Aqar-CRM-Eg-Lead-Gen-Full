#!/usr/bin/env node
/**
 * Compare a run to the last one, and say what changed.
 *
 * A k6 run on its own says whether the thresholds passed. That is not the question anyone asks
 * after a change; the question is "did this get worse", and it needs the previous run next to this
 * one. This reads the record `tests/load/lib/summary.js` writes, compares it to
 * `tests/load/baselines/<journey>.json`, and exits non-zero when the tail moved.
 *
 *   node tests/load/report.mjs --journey dashboard-read
 *   node tests/load/report.mjs --journey dashboard-read --write      # adopt this run as the baseline
 *   node tests/load/report.mjs --file tests/load/results/load-dashboard-read.json
 *
 * Rules:
 *   - a baseline is only comparable to a run of the same test type and the same peak VUs; comparing
 *     a smoke run to a load baseline is a number that means nothing, so it is refused;
 *   - p95 and p99 may regress by REGRESSION_PCT percent (default 10) before the run fails;
 *   - the error rate may not rise at all: a run that got flakier is a regression whatever the
 *     latency did;
 *   - a failed threshold fails the report, because the budget is the contract and the comparison is
 *     the trend.
 */
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const RESULTS_DIR = 'tests/load/results';
const BASELINE_DIR = 'tests/load/baselines';
const REGRESSION_PCT = Number(process.env.REGRESSION_PCT || 10);

function arg(name, fallback = undefined) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const next = process.argv[index + 1];
  return next && !next.startsWith('--') ? next : true;
}

const journey = arg('journey');
const explicitFile = arg('file');
const write = arg('write') === true;

function fail(message) {
  console.error(`report: ${message}`);
  process.exit(2);
}

function newestResultFor(name) {
  if (!existsSync(RESULTS_DIR)) fail(`no ${RESULTS_DIR} directory. Run a journey first: tests/load/run.sh ${name}`);
  const matches = readdirSync(RESULTS_DIR)
    .filter((file) => file.endsWith(`-${name}.json`))
    .map((file) => ({ file: join(RESULTS_DIR, file), at: JSON.parse(readFileSync(join(RESULTS_DIR, file), 'utf8')).finished_at ?? '' }))
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));
  if (matches.length === 0) fail(`no result for "${name}" in ${RESULTS_DIR}.`);
  return matches.at(-1).file;
}

const resultPath = explicitFile && explicitFile !== true ? explicitFile : journey && journey !== true ? newestResultFor(journey) : null;
if (!resultPath) fail('pass --journey <name> or --file <path>.');
if (!existsSync(resultPath)) fail(`${resultPath} does not exist.`);

const run = JSON.parse(readFileSync(resultPath, 'utf8'));
const baselinePath = join(BASELINE_DIR, `${run.journey}.json`);
const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : null;

function pct(before, after) {
  if (typeof before !== 'number' || before === 0 || typeof after !== 'number') return null;
  return Number((((after - before) / before) * 100).toFixed(1));
}

function cell(before, after, suffix = ' ms') {
  const change = pct(before, after);
  const shown = `${before ?? '-'} → ${after ?? '-'}${suffix}`;
  return change === null ? shown : `${shown}  (${change > 0 ? '+' : ''}${change}%)`;
}

const lines = [];
lines.push('');
lines.push(`${run.journey}  ·  ${run.test_type}  ·  ${run.target}`);
lines.push(`run      ${resultPath}`);
lines.push(`baseline ${baseline ? baselinePath : 'none yet'}`);
lines.push('');

const problems = [];

if (!run.passed) problems.push('a threshold failed in this run');
for (const [name, ok] of Object.entries(run.thresholds ?? {})) {
  if (!ok) problems.push(`threshold ${name} failed`);
}

if (!baseline) {
  lines.push('No baseline. This run is the first of its kind for this journey.');
  lines.push('Adopt it with --write, and the next run is compared to it.');
} else if (baseline.test_type !== run.test_type) {
  lines.push(
    `Not comparable: the baseline is a ${baseline.test_type} run and this is a ${run.test_type} run. ` +
      'Compare like with like, or adopt this run with --write if the baseline is stale.',
  );
} else if ((baseline.shape?.peak_vus ?? 0) !== (run.shape?.peak_vus ?? 0)) {
  lines.push(
    `Not comparable: the baseline peaked at ${baseline.shape?.peak_vus} VUs and this run at ` +
      `${run.shape?.peak_vus}. Hold the shape constant, or adopt this run with --write.`,
  );
} else {
  const before = baseline.measured?.duration_ms ?? {};
  const after = run.measured?.duration_ms ?? {};
  lines.push('latency');
  for (const key of ['p50', 'p90', 'p95', 'p99', 'max']) {
    lines.push(`  ${key.padEnd(4)} ${cell(before[key], after[key])}`);
    if ((key === 'p95' || key === 'p99') && typeof before[key] === 'number' && typeof after[key] === 'number') {
      const change = pct(before[key], after[key]);
      if (change !== null && change > REGRESSION_PCT) {
        problems.push(`${key} regressed ${change}% against the baseline (allowed ${REGRESSION_PCT}%)`);
      }
    }
  }
  const errorsBefore = baseline.measured?.error_rate ?? 0;
  const errorsAfter = run.measured?.error_rate ?? 0;
  lines.push(`  errors ${cell((errorsBefore * 100).toFixed(3), (errorsAfter * 100).toFixed(3), '%')}`);
  if (errorsAfter > errorsBefore) problems.push('the error rate rose against the baseline');
  lines.push('');
}

if (write) {
  if (!existsSync(BASELINE_DIR)) mkdirSync(BASELINE_DIR, { recursive: true });
  writeFileSync(baselinePath, `${JSON.stringify(run, null, 2)}\n`);
  lines.push(`Adopted as the baseline: ${baselinePath}`);
}

if (problems.length === 0) {
  lines.push('Result: passed. No regression against the baseline.');
} else {
  lines.push('Result: FAILED');
  for (const problem of problems) lines.push(`  - ${problem}`);
}
lines.push('');
console.log(lines.join('\n'));
process.exit(problems.length === 0 ? 0 : 1);
