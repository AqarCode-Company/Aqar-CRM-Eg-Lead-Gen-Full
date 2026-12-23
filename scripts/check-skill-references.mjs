#!/usr/bin/env node
/**
 * Check that every repository path the skills name in backticks exists.
 *
 * A skill is read as instruction. When it says "read `docs/backup-restore.md`" and that file moved,
 * the agent reading it either reports a missing document or, worse, assumes it read one. Four paths
 * had drifted this way at once - the backup policy, the drill record, the current-state assessment
 * and the website price list - and each was found by hand.
 *
 * `check-docs.mjs` already resolves relative markdown links. A path inside backticks is not a link,
 * so it was never checked. This script checks those, in both languages of every skill.
 *
 *   node scripts/check-skill-references.mjs            # exit 1 on any missing path
 *   node scripts/check-skill-references.mjs --root DIR # check a fixture instead of this repository
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * Paths a skill names on purpose although nothing is there yet.
 *
 * A planned path is exempt only inside the skill that owns the planned work. Without that scope,
 * adding the same path to an unrelated skill silently bypasses the reference check.
 */
export const PLANNED = new Map([
  ['api/webhooks/paymob.ts', {
    skill: 'payments-and-billing',
    reason: 'payments-and-billing names the handler it does not have yet',
  }],
  ['api/webhooks/kashier.ts', {
    skill: 'payments-and-billing',
    reason: 'payments-and-billing names the handler it does not have yet',
  }],
]);

const PATH_IN_BACKTICKS = /`((?:docs|scripts|ops|db|api|tests)\/[A-Za-z0-9_./-]+\.(?:md|mjs|json|sql|ts|tsx|sh|yml|yaml))`/g;

/** A shape rather than a file: `db/migrations/NNNN_description.sql`, `api/v1/<route>.ts`. */
function isPlaceholder(reference) {
  return /NNNN|<|>|\*|\{|\$/.test(reference);
}

function markdownFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return markdownFiles(full);
    return entry.name.endsWith('.md') ? [full] : [];
  });
}

/**
 * Every missing reference, as `file:line  path`, in the order the files were read.
 * A path repeated in a file is reported once per occurrence: the second one is a second place a
 * reader is sent to a document that is not there.
 */
export function missingReferences(root = DEFAULT_ROOT) {
  const missing = [];
  const skillsRoot = path.join(root, '.agents', 'skills');
  for (const file of markdownFiles(skillsRoot)) {
    const relativeSkillPath = path.relative(skillsRoot, file);
    const skillName = relativeSkillPath.split(path.sep)[0];
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, index) => {
      for (const match of line.matchAll(PATH_IN_BACKTICKS)) {
        const reference = match[1];
        if (isPlaceholder(reference)) continue;

        const planned = PLANNED.get(reference);
        if (planned) {
          if (planned.skill === skillName) continue;
          missing.push(
            `${path.relative(root, file)}:${index + 1}  ${reference} (planned exception belongs to ${planned.skill})`,
          );
          continue;
        }

        if (!fs.existsSync(path.join(root, reference))) {
          missing.push(`${path.relative(root, file)}:${index + 1}  ${reference}`);
        }
      }
    });
  }
  return missing;
}

function main(argv) {
  const rootIndex = argv.indexOf('--root');
  const root = rootIndex === -1 ? DEFAULT_ROOT : path.resolve(argv[rootIndex + 1]);
  const missing = missingReferences(root);
  if (missing.length === 0) {
    console.log('skill references: every path named in a skill exists');
    return 0;
  }
  console.error(`skill references: ${missing.length} path(s) named in a skill do not exist or use an out-of-scope planned exception`);
  for (const entry of missing) console.error(`  ${entry}`);
  return 1;
}

if (process.argv[1] && import.meta.url === `file://${path.resolve(process.argv[1])}`) {
  process.exitCode = main(process.argv.slice(2));
}
