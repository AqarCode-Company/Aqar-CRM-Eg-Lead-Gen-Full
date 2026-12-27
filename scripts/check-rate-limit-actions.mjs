#!/usr/bin/env node
/**
 * Drift guard for the rate-limit vocabulary.
 *
 * `DB_ACTION_RATE_LIMITS` in `api/_lib/db.ts` decides which actions are limited, and the guard that
 * runs before every handler writes the action's own name into `crm.api_rate_limits.action`. That
 * column is a CHECK constraint, and the two lists had never been compared: `attachment-upload` was
 * added to the map and not to the constraint, so every attachment upload inserted a word the column
 * refused (23514 on `api_rate_limits_action_check`), the catch reported the limiter store unavailable
 * and the screen got a 503 with code `unavailable`. No upload reached its handler, in any environment.
 *
 * So the map is held against the constraint in the one direction that matters: every action the map
 * limits must be a word the column accepts. The other direction is deliberately not checked - the
 * vocabulary is wider than this map by design, because `email-send` and `sheets-fetch` are limited by
 * the email and Sheets callers, which call the limiter directly and never go through it.
 *
 * The constraint is read from the migration chain - the last migration that defines
 * `api_rate_limits_action_check` is the one the database enforces - and not from `db/schema.sql`,
 * which still carries the two-value list `0000` shipped with: `0032` widened it to thirteen and never
 * touched the snapshot, so a guard reading the snapshot would fail over drift that has nothing to do
 * with `db.ts`. Nothing is hardcoded here; both sides come from the tree.
 *
 *   node scripts/check-rate-limit-actions.mjs            # exit 1 on any difference
 *   node scripts/check-rate-limit-actions.mjs --root DIR # check a fixture instead of this repository
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';

const DEFAULT_ROOT = fileURLToPath(new URL('..', import.meta.url));

/** The actions `api/_lib/db.ts` limits, in the order the map lists them. */
export function readRateLimitedActions(root = DEFAULT_ROOT) {
  const source = fs.readFileSync(path.join(root, 'api', '_lib', 'db.ts'), 'utf8');
  const start = source.indexOf('DB_ACTION_RATE_LIMITS');
  if (start < 0) throw new Error('api/_lib/db.ts: DB_ACTION_RATE_LIMITS is not there');
  const open = source.indexOf('{', start);
  const close = source.indexOf('\n};', open);
  if (open < 0 || close < 0) throw new Error('api/_lib/db.ts: DB_ACTION_RATE_LIMITS is not an object literal');
  const body = source.slice(open, close);
  const actions = [];
  for (const match of body.matchAll(/['"]([a-z0-9][a-z0-9-]*)['"]\s*:\s*\{/g)) actions.push(match[1]);
  if (actions.length === 0) throw new Error('api/_lib/db.ts: DB_ACTION_RATE_LIMITS lists no action');
  return actions;
}

/**
 * The words the last `api_rate_limits_action_check` in the chain allows.
 *
 * The down files are skipped: they restore the previous list, and a down file sorts after its up file
 * by name, so reading them would hand back the vocabulary the migration just replaced.
 */
export function readConstraintVocabulary(root = DEFAULT_ROOT) {
  const dir = path.join(root, 'db', 'migrations');
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.sql') && !name.endsWith('.down.sql'))
    .sort();
  let vocabulary = null;
  let source = null;
  for (const name of files) {
    const text = fs.readFileSync(path.join(dir, name), 'utf8');
    if (!text.includes('api_rate_limits_action_check')) continue;
    // The last `action in (` in the file is the list it writes; the constraint's name appears again on
    // the `validate` line, so anchoring on the name and searching forward would miss this migration.
    const inList = text.lastIndexOf('action in (');
    if (inList < 0) continue;
    const end = text.indexOf(')', text.indexOf(')', inList) + 1);
    const words = [...text.slice(inList, end).matchAll(/'([a-z0-9][a-z0-9-]*)'/g)].map((match) => match[1]);
    if (words.length > 0) {
      vocabulary = words;
      source = `db/migrations/${name}`;
    }
  }
  if (!vocabulary) throw new Error('db/migrations: no migration defines api_rate_limits_action_check');
  return { vocabulary, source };
}

/** The differences, each named so the fix is obvious from the failure. */
export function checkRateLimitActions(root = DEFAULT_ROOT) {
  const actions = readRateLimitedActions(root);
  const { vocabulary, source } = readConstraintVocabulary(root);
  const allowed = new Set(vocabulary);
  const problems = [];
  for (const action of actions) {
    if (!allowed.has(action)) {
      problems.push(`${action}: limited in api/_lib/db.ts but not allowed by ${source} - the insert fails with 23514 and the action answers 503`);
    }
  }
  return { problems, actions, vocabulary, source };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const argRoot = process.argv.indexOf('--root');
  const root = argRoot > 0 ? path.resolve(process.argv[argRoot + 1]) : DEFAULT_ROOT;
  const { problems, actions, vocabulary, source } = checkRateLimitActions(root);
  if (problems.length > 0) {
    console.error('rate-limit vocabulary drifted: ' + problems.length);
    for (const problem of problems) console.error('  - ' + problem);
    console.error('');
    console.error('Every action in the map needs its word in ' + source + '.');
    console.error('Add the word in a migration, or take the action out of the map.');
    process.exitCode = 1;
  } else {
    console.log(`rate-limit vocabulary: ${actions.length} actions, all allowed by ${source}`);
    void vocabulary;
  }
}
