import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The CI workflow's gate has one job that matters more than the rest: the database steps must run
 * before anything lands on `main`. Two shapes of change can quietly remove that without failing
 * anything, so both are pinned here.
 *
 * 1. A stacked pull request runs a cheap gate: no database, no migration apply, no tenant-boundary
 *    suite, no anti-skip gate. That is deliberate. But retargeting that pull request at `main` is a
 *    `pull_request` `edited` event, and `edited` is not one of the default activity types. Without
 *    it, the cheap run's green "Verify application" stands for the head commit, and the full gate
 *    never runs before the merge. This test fails if the trigger list loses `edited`.
 *
 * 2. The database steps are gated on `FULL_GATE`. If one loses its condition it either runs without
 *    a database on a stacked layer and fails there, or - worse - the anti-skip gate stops applying
 *    where the suites are expected. This test names each step that must stay behind the full gate.
 *
 * It reads the workflow as text rather than parsing YAML: the repository has no YAML parser in its
 * dependencies, and the assertions are about lines that are stable and few.
 */
const workflow = readFileSync(join(process.cwd(), '.github/workflows/ci.yml'), 'utf8');
const lines = workflow.split('\n');

const fullGateSteps = [
  'Verify migration dry-run performs no database writes',
  'Apply migrations to the disposable database',
  'Run read-only tenant integrity audit',
  'Create isolated tenant-boundary test database',
  'Run PostgreSQL tenant-boundary security regressions',
  'Run unit, contract, and PostgreSQL integration tests',
  'Fail when the database suites did not run',
];

function stepBlock(name: string): string[] {
  const start = lines.findIndex((line) => line.trim() === `- name: ${name}`);
  expect(start, `step "${name}" is missing from ci.yml`).toBeGreaterThan(-1);
  const block: string[] = [];
  for (let index = start; index < lines.length; index += 1) {
    const line = lines[index];
    // A step ends at the next `- name:` or at a line that leaves the step's indentation.
    if (index > start && /^\s{6}- name:/.test(line)) break;
    block.push(line);
  }
  return block;
}

describe('the CI gate', () => {
  it('runs on a base-branch change, so a retargeted stack still gets the full gate', () => {
    const trigger = lines.findIndex((line) => line.trim() === 'pull_request:');
    expect(trigger, 'ci.yml has no pull_request trigger').toBeGreaterThan(-1);

    const types = lines[trigger + 1] ?? '';
    expect(types.trim().startsWith('types:')).toBe(true);
    for (const activity of ['opened', 'synchronize', 'reopened', 'edited']) {
      expect(types).toContain(activity);
    }
  });

  it('decides the full gate from the pull request base, not from the event name alone', () => {
    const fullGate = lines.find((line) => line.trim().startsWith('FULL_GATE:'));
    expect(fullGate).toBeDefined();
    expect(fullGate).toContain("github.event.pull_request.base.ref == 'main'");
    // A push or a dispatch has no pull request, so it must be a full gate by the first clause.
    expect(fullGate).toContain("github.event_name != 'pull_request'");
  });

  it.each(fullGateSteps)('keeps "%s" behind the full gate', (name) => {
    const block = stepBlock(name);
    expect(block.join('\n')).toContain("if: env.FULL_GATE == 'true'");
  });
});
