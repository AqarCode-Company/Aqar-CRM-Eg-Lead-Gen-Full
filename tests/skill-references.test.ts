import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/**
 * `scripts/check-skill-references.mjs` is what keeps a skill from sending a reader to a document
 * that moved. Four paths had drifted at once - the backup policy, the drill record, the
 * current-state assessment and the website price list - and each was found by hand.
 *
 * Each case runs the real script, so the exit code is the evidence rather than a reading of the
 * source. The interesting cases are the last two: a guard that only passes would be
 * indistinguishable from a guard that checks nothing, and one that flags a path the skill names on
 * purpose would force the skill to stop describing what it is asking for.
 */
const script = 'scripts/check-skill-references.mjs';

function run(root: string) {
  const result = spawnSync(process.execPath, [script, '--root', root], { encoding: 'utf8' });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

/** A fixture holding the real skills and nothing else, so every real path is missing. */
function skillsOnly(): string {
  const root = mkdtempSync(join(tmpdir(), 'skill-refs-'));
  cpSync('.agents/skills', join(root, '.agents/skills'), { recursive: true });
  return root;
}

describe('skill references', () => {
  it('passes on this repository', () => {
    const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    expect(`${result.stdout}${result.stderr}`).toContain('every path named in a skill exists');
    expect(result.status).toBe(0);
  });

  it('fails on a path that is not there, and names the file and line', () => {
    const root = skillsOnly();
    try {
      const { status, out } = run(root);
      expect(status).toBe(1);
      // A path that is genuinely missing, and the document that names it.
      expect(out).toContain('docs/database/backup-restore.md');
      expect(out).toMatch(/\.agents\/skills\/[a-z-]+\/SKILL(\.ar)?\.md:\d+/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('stops reporting a path once the document exists', () => {
    const root = skillsOnly();
    try {
      const before = run(root);
      expect(before.out).toContain('docs/database/backup-restore.md');

      const target = join(root, 'docs/database/backup-restore.md');
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, '# Backup and restore\n');

      const after = run(root);
      expect(after.out).not.toContain('docs/database/backup-restore.md');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('ignores a planned path and a placeholder shape', () => {
    const root = skillsOnly();
    try {
      const { out } = run(root);
      // The payments skill names the gateway handlers it does not have yet, on purpose.
      expect(out).not.toContain('api/webhooks/paymob.ts');
      expect(out).not.toContain('api/webhooks/kashier.ts');
      // `db/migrations/NNNN_description.sql` is a shape, not a file.
      expect(out).not.toContain('NNNN');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
