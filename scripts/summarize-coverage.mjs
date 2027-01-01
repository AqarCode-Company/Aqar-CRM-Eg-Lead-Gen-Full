#!/usr/bin/env node
/**
 * Print a short coverage summary from Vitest's coverage-summary.json.
 *
 * Usage:
 *   node scripts/summarize-coverage.mjs
 *   node scripts/summarize-coverage.mjs coverage/coverage-summary.json
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const path = resolve(process.argv[2] || 'coverage/coverage-summary.json');
if (!existsSync(path)) {
  console.error(`Missing ${path} — run: pnpm run test:coverage`);
  process.exit(1);
}

const data = JSON.parse(readFileSync(path, 'utf8'));
const total = data.total;
if (!total) {
  console.error('No total block in coverage-summary.json');
  process.exit(1);
}

function fmt(metric) {
  const pct = metric.pct;
  const covered = metric.covered;
  const full = metric.total;
  return `${pct}% (${covered}/${full})`;
}

console.log('Coverage summary');
console.log(`  Statements : ${fmt(total.statements)}`);
console.log(`  Branches   : ${fmt(total.branches)}`);
console.log(`  Functions  : ${fmt(total.functions)}`);
console.log(`  Lines      : ${fmt(total.lines)}`);

// Lowest-covered files (by lines pct), skip total
const files = Object.entries(data)
  .filter(([k]) => k !== 'total')
  .map(([file, m]) => ({ file, lines: m.lines?.pct ?? 0, stmts: m.statements?.pct ?? 0 }))
  .sort((a, b) => a.lines - b.lines)
  .slice(0, 15);

if (files.length) {
  console.log('');
  console.log('Lowest line coverage (top 15):');
  for (const f of files) {
    console.log(`  ${String(f.lines).padStart(6)}%  ${f.file}`);
  }
}
