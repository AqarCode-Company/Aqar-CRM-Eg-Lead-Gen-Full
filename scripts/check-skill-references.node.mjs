import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { missingReferences } from './check-skill-references.mjs';

function withSkillFixture(run) {
  const root = mkdtempSync(join(tmpdir(), 'aqar-skill-refs-'));
  try {
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function writeSkill(root, skill, english, arabic = '') {
  const dir = join(root, '.agents', 'skills', skill);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), english);
  if (arabic) writeFileSync(join(dir, 'SKILL.ar.md'), arabic);
}

test('planned webhook paths are exempt only in their owning skill, in both languages', () => {
  withSkillFixture((root) => {
    writeSkill(
      root,
      'payments-and-billing',
      'The proposed handlers are `api/webhooks/paymob.ts` and `api/webhooks/kashier.ts`.\n',
      'المعالجات المقترحة `api/webhooks/paymob.ts` و`api/webhooks/kashier.ts`.\n',
    );

    assert.deepEqual(missingReferences(root), []);
  });
});

test('a planned path referenced by another skill is reported', () => {
  withSkillFixture((root) => {
    writeSkill(root, 'payments-and-billing', 'Proposed: `api/webhooks/paymob.ts`.\n');
    writeSkill(root, 'database-operations', 'Read `api/webhooks/paymob.ts`.\n');

    assert.deepEqual(missingReferences(root), [
      '.agents/skills/database-operations/SKILL.md:1  api/webhooks/paymob.ts (planned exception belongs to payments-and-billing)',
    ]);
  });
});

test('existing repository references pass and missing concrete references fail', () => {
  withSkillFixture((root) => {
    mkdirSync(join(root, 'docs', 'database'), { recursive: true });
    writeFileSync(join(root, 'docs', 'database', 'guide.md'), '# Guide\n');
    writeSkill(
      root,
      'database-schema-design',
      'Read `docs/database/guide.md` and `docs/database/missing.md`.\nUse the shape `db/migrations/NNNN_example.sql`.\n',
    );

    assert.deepEqual(missingReferences(root), [
      '.agents/skills/database-schema-design/SKILL.md:1  docs/database/missing.md',
    ]);
  });
});
