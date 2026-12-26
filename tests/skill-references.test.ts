import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * `scripts/check-skill-references.mjs` is what keeps a skill from sending a reader to a document
 * that moved, or telling it to run a script that no longer exists. Four paths had drifted at once -
 * the backup policy, the drill record, the current-state assessment and the website price list - and
 * each was found by hand.
 *
 * Each case runs the real script against a fixture, so the exit code is the evidence rather than a
 * reading of the source. The last three are the ones that matter: a guard that only passes would be
 * indistinguishable from a guard that checks nothing, a target the skill names on purpose must not
 * fail it, and a scan that reads nothing must not look like a clean run.
 */
const script = 'scripts/check-skill-references.mjs';

function run(root: string) {
  const result = spawnSync(process.execPath, [script, '--root', root], { encoding: 'utf8' });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
}

/**
 * A repository just large enough to be checked: one skill in both languages, a script it may name,
 * a document it may read, and the catalog directory the scan also reads.
 */
function fixture(body: { english?: string; arabic?: string; migration?: string } = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'skill-refs-'));
  const skill = join(root, '.agents/skills/example');
  mkdirSync(skill, { recursive: true });
  mkdirSync(join(root, 'docs/agents'), { recursive: true });
  mkdirSync(join(root, 'docs/architecture'), { recursive: true });
  mkdirSync(join(root, 'scripts'), { recursive: true });
  mkdirSync(join(root, 'db/migrations'), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'fixture', scripts: { 'check:docs': 'node scripts/check-docs.mjs' } }));
  writeFileSync(join(root, 'scripts/check-docs.mjs'), '// the script a skill may name\n');
  writeFileSync(join(root, 'docs/architecture/overview.md'), '# Overview\n');
  writeFileSync(join(root, 'db/migrations/0001_init.sql'), 'create table if not exists crm.companies (id text);\n');
  if (body.migration) writeFileSync(join(root, 'db/migrations/0002_extra.sql'), body.migration);
  writeFileSync(
    join(skill, 'SKILL.md'),
    body.english
      ?? [
        '---',
        'name: example',
        'description: A fixture skill.',
        '---',
        '',
        'Read `docs/architecture/overview.md` and run `pnpm run check:docs`.',
        'The table is `crm.companies`.',
        '',
      ].join('\n'),
  );
  writeFileSync(
    join(skill, 'SKILL.ar.md'),
    body.arabic ?? 'اقرأ `docs/architecture/overview.md` وشغّل `pnpm run check:docs`.\n',
  );
  return root;
}

describe('skill references', () => {
  it('passes on this repository', () => {
    const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    const out = `${result.stdout}${result.stderr}`;
    expect(out).toContain('every command and every path named in a skill resolves');
    expect(result.status).toBe(0);
    // The whole-repository scan spawns a fresh Node process; under load that is more than the
    // default 5s, so the check gets an explicit budget rather than flaking.
  }, 60_000);

  it('passes on a skill whose script, document and table all exist', () => {
    const root = fixture();
    try {
      const { status, out } = run(root);
      expect(status).toBe(0);
      expect(out).toContain('every command and every path named in a skill resolves');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('fails on a script that does not exist, and on a path that does not, naming both', () => {
    const root = fixture({
      english: [
        '---',
        'name: example',
        'description: A fixture skill.',
        '---',
        '',
        'Run `pnpm run no-such-script` before reading `src/does/not/exist.ts`.',
        '',
      ].join('\n'),
    });
    try {
      const { status, out } = run(root);
      expect(status).toBe(1);
      expect(out).toContain('pnpm run no-such-script');
      expect(out).toContain('src/does/not/exist.ts');
      expect(out).toMatch(/\.agents\/skills\/example\/SKILL\.md:\d+/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('fails on a table whose create table is commented out', () => {
    // A migration that comments out its `create table` does not create the table, and the ledger
    // records nothing. Reading the raw file made `crm.ghost` resolve, so a skill naming it passed
    // while the table was not there.
    const root = fixture({
      english: [
        '---',
        'name: example',
        'description: A fixture skill.',
        '---',
        '',
        'Write to `crm.ghost`.',
        '',
      ].join('\n'),
      migration: '-- create table crm.ghost (id text);\n',
    });
    try {
      const { status, out } = run(root);
      expect(status).toBe(1);
      expect(out).toContain('crm.ghost');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('still resolves a table that a later statement in the same file creates', () => {
    // The strip must not eat the statements around a comment: a file with a commented-out table
    // and a live one has to keep the live one.
    const root = fixture({
      english: [
        '---',
        'name: example',
        'description: A fixture skill.',
        '---',
        '',
        'Write to `crm.real_table`.',
        '',
      ].join('\n'),
      migration: '/* retired: create table crm.ghost (id text); */\ncreate table crm.real_table (id text);\n',
    });
    try {
      const { status, out } = run(root);
      expect(status).toBe(0);
      expect(out).toContain('every command and every path named in a skill resolves');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('stays quiet for a path the skill names as a target', () => {
    const root = fixture({
      english: [
        '---',
        'name: example',
        'description: A fixture skill.',
        '---',
        '',
        'Target: `docs/architecture/not-written-yet.md` once the phase lands.',
        '',
      ].join('\n'),
      arabic: 'مخطط: `docs/architecture/not-written-yet.md` بعد اكتمال المرحلة.\n',
    });
    try {
      const { status, out } = run(root);
      expect(status).toBe(0);
      expect(out).not.toContain('not-written-yet');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('fails by name when the scan reads no skills at all', () => {
    const root = mkdtempSync(join(tmpdir(), 'skill-refs-empty-'));
    try {
      mkdirSync(join(root, '.agents/skills'), { recursive: true });
      const { status, out } = run(root);
      expect(status).toBe(1);
      expect(out).toContain('the scan read nothing');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
