import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Every join from a tenant table into `crm.companies` carries the workspace predicate.
 *
 * `social_accounts.company_id` and the company it names live in the same workspace, so a join
 * without `c.workspace_id = a.workspace_id` can only cross tenants if the id is ever wrong - which
 * is exactly why it would survive: `saveSocialAccount` validates the company id today, and the day
 * someone loosens that, the join becomes the hole rather than the validation.
 *
 * This is a source assertion, not a behavioural one: it fails when the predicate is deleted, and
 * says which line to put it back on.
 */
describe('tenant predicates on the company joins', () => {
  it('keeps the workspace predicate on every crm.companies join in social.ts', () => {
    const source = readFileSync(join(process.cwd(), 'api/_lib/social.ts'), 'utf8');
    const joins = source
      .split('\n')
      .map((line, index) => ({ line: line.trim(), number: index + 1 }))
      .filter((entry) => /join\s+crm\.companies/i.test(entry.line));

    expect(joins.length, 'no company join found: has the file changed shape?').toBeGreaterThan(0);
    const offenders = joins
      .filter((entry) => !/workspace_id\s*=\s*\w+\.workspace_id/i.test(entry.line))
      .map((entry) => `social.ts:${entry.number}: ${entry.line}`);
    expect(offenders, 'add `and <alias>.workspace_id = <account alias>.workspace_id` to these joins').toEqual([]);
  });
});
