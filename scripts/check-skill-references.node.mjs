import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { scan } from './check-skill-references.mjs';

test('planned references are limited to the owning skill', () => {
  const root = mkdtempSync(join(tmpdir(), 'aqar-skill-refs-'));
  try {
    for (const skill of ['payments-and-billing', 'database-operations']) {
      const dir = join(root, '.agents', 'skills', skill);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'SKILL.md'), 'Read `api/webhooks/paymob.ts`.\n');
      writeFileSync(join(dir, 'SKILL.ar.md'), 'اقرأ `api/webhooks/kashier.ts`.\n');
    }
    const { failures } = scan(root);
    assert.equal(failures.length, 2);
    assert.ok(failures.every((failure) => failure.includes('database-operations') && failure.includes('payments-and-billing')));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
