#!/usr/bin/env node
/**
 * Fail the job when the database suites did not actually run.
 *
 * A suite that skips itself because DATABASE_URL or TEST_DATABASE_URL is missing looks exactly like a
 * green run in the summary. This reads vitest's JSON report and refuses to pass unless every database
 * suite executed tests against a real database.
 *
 * Two naming conventions are database suites here, and both are covered:
 *   *.integration.test.ts  handler, domain and cross-module suites
 *   *.postgres.test.ts     suites that talk to PostgreSQL directly (tenant boundary, integrity)
 *
 *   node scripts/assert-db-suites.mjs /tmp/vitest.json
 */
import fs from 'node:fs';

const DATABASE_SUITE = /\.(integration|postgres)\.test\.tsx?$/;

const reportPath = process.argv[2];
if (!reportPath || !fs.existsSync(reportPath)) {
  console.error(`No vitest report at ${reportPath ?? '(no path)'}; cannot prove the database suites ran.`);
  process.exit(1);
}

const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
const files = report.testResults ?? [];
const databaseSuites = files.filter((file) => DATABASE_SUITE.test(file.name ?? ''));

if (!databaseSuites.length) {
  console.error('No database test files were collected at all.');
  process.exit(1);
}

const skipped = databaseSuites.filter((file) =>
  (file.assertionResults ?? []).every((test) => test.status === 'pending' || test.status === 'skipped'),
);
const executed = databaseSuites.reduce(
  (sum, file) => sum + (file.assertionResults ?? []).filter((test) => test.status === 'passed').length,
  0,
);

if (skipped.length) {
  console.error('These database suites did not run:');
  for (const file of skipped) console.error(`  - ${file.name}`);
  console.error('They skip themselves when the database variables are missing, which is not a pass.');
  process.exit(1);
}

if (executed === 0) {
  console.error('The database suites ran but no test passed.');
  process.exit(1);
}

console.log(`${databaseSuites.length} database suites ran, ${executed} tests passed.`);
