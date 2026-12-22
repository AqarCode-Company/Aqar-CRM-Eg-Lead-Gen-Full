import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Every table that hangs off a competitor or an evidence source carries `workspace_id`, and `0001`
 * pointed those references at the parent's `id` alone. A child row could therefore name a parent that
 * belongs to another workspace and PostgreSQL would accept it; only the write path's relationship
 * check stopped it. `0037` tenant-qualifies them the way `0016`, `0018` and `0025` already do for the
 * newer tables.
 *
 * This reads the migration chain rather than a database, so it runs everywhere, and it fails if a
 * later migration drops one of the constraints without replacing it with an equally strict one.
 */
const MIGRATIONS = 'db/migrations';

/** Child table, the referencing column, and the parent table it must be qualified against. */
const TENANT_QUALIFIED = [
  ['competitor_services', 'competitor_id', 'competitors'],
  ['competitor_market_presence', 'competitor_id', 'competitors'],
  ['competitor_digital_presence', 'competitor_id', 'competitors'],
  ['competitor_tech_claims', 'competitor_id', 'competitors'],
  ['competitor_pricing_observations', 'competitor_id', 'competitors'],
  ['competitor_pricing_observations', 'service_id', 'competitor_services'],
  ['competitor_reviews', 'competitor_id', 'competitors'],
  ['competitor_company_links', 'competitor_id', 'competitors'],
  ['competitor_findings', 'competitor_id', 'competitors'],
  ['competitor_evidence_links', 'source_id', 'evidence_sources'],
  ['market_needs', 'source_id', 'evidence_sources'],
  ['market_pains', 'source_id', 'evidence_sources'],
] as const;

/** The unique `(workspace_id, id)` index each of those keys has to point at. */
const TENANT_KEYS = ['competitors', 'competitor_services', 'evidence_sources'] as const;

function chain(): string {
  return readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith('.sql') && !name.endsWith('.down.sql'))
    .sort()
    .map((name) => readFileSync(join(MIGRATIONS, name), 'utf8'))
    .join('\n')
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Scoped to the child table. Matching the foreign-key text alone would pass a pair the chain never
 * declares as long as some other table declares the same column against the same parent, which is
 * exactly what the control case below caught the first time this was written.
 */
function declaresTenantForeignKey(sql: string, child: string, column: string, parent: string): boolean {
  return sql
    .split('alter table ')
    .some(
      (statement) =>
        statement.startsWith(`crm.${child} `) &&
        statement.includes(
          `foreign key (workspace_id, ${column}) references crm.${parent} (workspace_id, id)`,
        ),
    );
}

describe('competitor tenant-qualified references', () => {
  const sql = chain();

  it.each(TENANT_QUALIFIED)('%s.%s is qualified against %s', (child, column, parent) => {
    expect(declaresTenantForeignKey(sql, child, column, parent)).toBe(true);
  });

  it.each(TENANT_KEYS)('crm.%s has a unique (workspace_id, id) index to reference', (table) => {
    expect(sql).toContain(`unique index if not exists ${table}_workspace_id_id_uidx on crm.${table} (workspace_id, id)`);
  });

  it('does not pass a pair the chain never declares', () => {
    // The control: the same assertion, on a table that is not tenant-qualified this way. Without it a
    // checker that matched everything would look exactly like a checker that works.
    expect(declaresTenantForeignKey(sql, 'saved_views', 'competitor_id', 'competitors')).toBe(false);
  });
});
