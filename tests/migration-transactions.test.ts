import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * No migration opens its own transaction.
 *
 * `scripts/apply-migrations.mjs` wraps every file in `begin; … commit;` and writes the
 * `crm.schema_migrations` row inside that transaction. A file that carries its own `commit;` ends the
 * runner's transaction early, so the ledger insert and anything after the file's commit run outside the
 * rollback: a failure there leaves the database half-migrated with a ledger row saying otherwise.
 *
 * Four files did this - 0001's rollback, both halves of 0039, and 0057's rollback - and it was harmless
 * only because each `commit;` happened to be the last line. The rule is checked rather than trusted,
 * because the next file to add one need not be so lucky.
 */
const MIGRATIONS = join(process.cwd(), 'db', 'migrations');

/**
 * The one file allowed to keep its own boundaries: an applied migration is byte-frozen.
 *
 * `0039_tenant_seed_ids.sql` has run everywhere, so rewriting it - even to remove a redundant pair of
 * boundaries - would change what a replayed database executes. The runner's transaction already wraps
 * it, so the hole this rule closes does not exist there; it is recorded rather than repaired.
 */
const FROZEN = new Map([['0039_tenant_seed_ids.sql', 'applied state: frozen, and the runner already wraps it']]);

describe('migration transaction boundaries', () => {
  it('leaves the transaction to the runner', () => {
    const offenders: string[] = [];
    for (const name of readdirSync(MIGRATIONS).filter((entry) => entry.endsWith('.sql') && !FROZEN.has(entry))) {
      const lines = readFileSync(join(MIGRATIONS, name), 'utf8').split('\n');
      lines.forEach((line, index) => {
        if (/^\s*(begin|start transaction)\s*;/i.test(line) || /^\s*(commit|rollback)\s*;/i.test(line)) {
          offenders.push(`${name}:${index + 1}: ${line.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
    // The exemption is the only one, so a second file added here is a decision somebody has to make.
    expect([...FROZEN.keys()]).toEqual(['0039_tenant_seed_ids.sql']);
  });
});
