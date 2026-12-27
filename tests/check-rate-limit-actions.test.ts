import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkRateLimitActions, readConstraintVocabulary, readRateLimitedActions } from '../scripts/check-rate-limit-actions.mjs';

/**
 * The guard that would have caught the upload outage.
 *
 * `attachment-upload` was added to `DB_ACTION_RATE_LIMITS` in api/_lib/db.ts and never to the CHECK
 * constraint on `crm.api_rate_limits.action`, so every upload inserted a word the column refused and
 * answered 503 - in every environment. These cases hold the guard to the two things it has to do: read
 * both lists from the tree, and name the action that is in one and not the other.
 */
describe('the rate-limit vocabulary guard', () => {
  let root: string | undefined;

  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
    root = undefined;
  });

  async function fixture(actions: string[], constraint: string[], down?: string[]) {
    root = await mkdtemp(join(tmpdir(), 'rate-limit-actions-'));
    await mkdir(join(root, 'api', '_lib'), { recursive: true });
    await mkdir(join(root, 'db', 'migrations'), { recursive: true });
    const map = actions.map((action) => `  '${action}': { max: 10, windowSeconds: 600 },`).join('\n');
    await writeFile(
      join(root, 'api', '_lib', 'db.ts'),
      `const DB_ACTION_RATE_LIMITS: Record<string, { max: number; windowSeconds: number }> = {\n${map}\n};\n`,
    );
    await writeFile(
      join(root, 'db', 'migrations', '0032_db_action_rate_limits.sql'),
      `alter table crm.api_rate_limits drop constraint if exists api_rate_limits_action_check;\n`
        + `alter table crm.api_rate_limits add constraint api_rate_limits_action_check\n`
        + `  check (action in (\n    ${constraint.map((word) => `'${word}'`).join(', ')}\n  ));\n`,
    );
    if (down) {
      await writeFile(
        join(root, 'db', 'migrations', '0032_db_action_rate_limits.down.sql'),
        `alter table crm.api_rate_limits add constraint api_rate_limits_action_check\n`
          + `  check (action in (${down.map((word) => `'${word}'`).join(', ')}));\n`,
      );
    }
    return root;
  }

  it('names an action the map limits and the constraint does not allow', async () => {
    const base = await fixture(['email-send', 'attachment-upload'], ['email-send']);
    expect(checkRateLimitActions(base).problems).toEqual([
      'attachment-upload: limited in api/_lib/db.ts but not allowed by db/migrations/0032_db_action_rate_limits.sql - the insert fails with 23514 and the action answers 503',
    ]);
  });

  it('passes when every limited action is in the constraint', async () => {
    const base = await fixture(['email-send', 'attachment-upload'], ['email-send', 'sheets-fetch', 'attachment-upload']);
    expect(checkRateLimitActions(base).problems).toEqual([]);
  });

  it('does not fail on a constraint word no action in the map uses', async () => {
    // The vocabulary is wider by design: email-send and sheets-fetch are limited by the email and
    // Sheets callers, which call the limiter directly instead of going through the map.
    const base = await fixture(['job-step'], ['job-step', 'email-send', 'sheets-fetch']);
    expect(checkRateLimitActions(base).problems).toEqual([]);
  });

  it('reads the list a migration writes, not the one its rollback restores', async () => {
    const base = await fixture(['email-send', 'attachment-upload'], ['email-send', 'attachment-upload'], ['email-send']);
    expect(checkRateLimitActions(base).problems).toEqual([]);
    expect(readConstraintVocabulary(base).vocabulary).toEqual(['email-send', 'attachment-upload']);
  });

  it('reads the actions out of db.ts without a third copy of the list', async () => {
    const base = await fixture(['job-step', 'social-tick'], ['job-step', 'social-tick']);
    expect(readRateLimitedActions(base)).toEqual(['job-step', 'social-tick']);
  });
});
