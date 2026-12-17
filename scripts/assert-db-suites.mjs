#!/usr/bin/env node
/**
 * Fail the job when the database suites did not actually run.
 *
 * A suite that skips itself because DATABASE_URL or TEST_DATABASE_URL is missing looks exactly like a
 * green run in the summary. This reads vitest's JSON report and refuses to pass unless the
 * integration files executed tests against a real database.
 *
 *   node scripts/assert-db-suites.mjs /tmp/vitest.json
 */
import fs from 'node:fs';

const reportPath = process.argv[2];
if (!reportPath || !fs.existsSync(reportPath)) {
  console.error(`No vitest report at ${reportPath ?? '(no path)'}; cannot prove the database suites ran.`);
  process.exit(1);
}

const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
const files = report.testResults ?? [];
const integration = files.filter((file) => /\.integration\.test\.tsx?$/.test(file.name ?? ''));

if (!integration.length) {
  console.error('No integration test files were collected at all.');
  process.exit(1);
}

const skipped = integration.filter((file) => (file.assertionResults ?? []).every((test) => test.status === 'pending' || test.status === 'skipped'));
const executed = integration.reduce(
  (sum, file) => sum + (file.assertionResults ?? []).filter((test) => test.status === 'passed').length,
  0,
);

if (skipped.length) {
  console.error('These integration suites did not run:');
  for (const file of skipped) console.error(`  - ${file.name}`);
  console.error('They skip themselves when the database variables are missing, which is not a pass.');
  process.exit(1);
}

if (executed === 0) {
  console.error('The integration files ran but no test passed.');
  process.exit(1);
}

console.log(`${integration.length} integration suites ran, ${executed} tests passed.`);
