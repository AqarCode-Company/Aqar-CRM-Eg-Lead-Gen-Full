import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const script = join(process.cwd(), 'scripts', 'check-alerts.mjs');

function run(rules: unknown, metrics = '') {
  const root = mkdtempSync(join(tmpdir(), 'aqar-alert-guard-'));
  const rulesFile = join(root, 'rules.json');
  const metricsFile = join(root, 'metrics.txt');
  const stateFile = join(root, 'state.json');
  writeFileSync(rulesFile, JSON.stringify({ rules }));
  writeFileSync(metricsFile, metrics);
  return spawnSync('node', [script, '--rules', rulesFile, '--metrics-file', metricsFile, '--state', stateFile], {
    cwd: process.cwd(),
    encoding: 'utf8',
  });
}

describe('alert rule guard', () => {
  it('fails when the configured alert-rule scope is empty', () => {
    const result = run([]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('alert rules scope is empty');
  });

  it('evaluates a real rule rather than accepting an empty rule set', () => {
    const result = run([{ name: 'requests-high', expr: 'http_requests_total > 10', severity: 'warning', summary: 'High requests', runbook: 'docs/runbook.md' }]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('"rules": 1');
  });
});
