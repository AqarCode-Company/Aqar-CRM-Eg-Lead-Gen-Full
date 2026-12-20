#!/usr/bin/env node
/**
 * Fail the job when the database suites did not actually run.
 *
 * A suite that skips itself because DATABASE_URL or TEST_DATABASE_URL is missing looks exactly like a
 * green run in the summary. This reads Vitest's JSON reports and refuses to pass unless every
 * database suite executed tests against a real database.
 *
 * Two naming conventions are database suites here, and both are covered:
 *   *.integration.test.ts  handler, domain and cross-module suites
 *   *.postgres.test.ts     suites that talk to PostgreSQL directly (tenant boundary, integrity)
 *
 * Several reports are accepted because the tenant-boundary suite runs in its own process: it points
 * process.env.DATABASE_URL at its own database at import time, so it cannot share a worker with the
 * suites that use the main test database.
 *
 *   node scripts/assert-db-suites.mjs /tmp/vitest.json /tmp/vitest-postgres.json
 */
import fs from 'node:fs';

const DATABASE_SUITE = /\.(integration|postgres)\.test\.tsx?$/;

const reportPaths = process.argv.slice(2).filter(Boolean);
if (!reportPaths.length) {
  console.error('No vitest report path given; cannot prove the database suites ran.');
  process.exit(1);
}

const files = [];
for (const reportPath of reportPaths) {
  if (!fs.existsSync(reportPath)) {
    console.error(`No vitest report at ${reportPath}; cannot prove the database suites ran.`);
    process.exit(1);
  }
  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  files.push(...(report.testResults ?? []));
}

// A suite can appear in more than one report: the tenant-boundary file is collected by the main run
// too, where it skips because only the tenant run has its database variable. Group by file name and
// judge the suite by the best result it produced anywhere, or a suite that ran in its own process
// would still fail the gate on the report where it skipped.
const byName = new Map();
for (const file of files) {
  const name = file.name ?? '';
  if (!DATABASE_SUITE.test(name)) continue;
  const entry = byName.get(name) ?? { name, runs: [] };
  entry.runs.push(file);
  byName.set(name, entry);
}

const databaseSuites = [...byName.values()];

if (!databaseSuites.length) {
  console.error('No database test files were collected at all.');
  process.exit(1);
}

const allSkipped = (file) =>
  (file.assertionResults ?? []).every((test) => test.status === 'pending' || test.status === 'skipped');
const passedIn = (file) => (file.assertionResults ?? []).filter((test) => test.status === 'passed').length;

const skipped = databaseSuites.filter((suite) => suite.runs.every(allSkipped));
const executed = databaseSuites.reduce((sum, suite) => sum + Math.max(...suite.runs.map(passedIn)), 0);

if (skipped.length) {
  console.error('These database suites did not run:');
  for (const suite of skipped) console.error(`  - ${suite.name}`);
  console.error('They skip themselves when the database variables are missing, which is not a pass.');
  process.exit(1);
}

if (executed === 0) {
  console.error('The database suites ran but no test passed.');
  process.exit(1);
}

console.log(`${databaseSuites.length} database suites ran across ${reportPaths.length} report(s), ${executed} tests passed.`);
