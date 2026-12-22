import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * `0001` pointed the competitor and evidence children at the parent's `id` alone, so a child could
 * name a parent in another workspace and PostgreSQL would accept it. `0037` tenant-qualifies those
 * references the way `0016`, `0018` and `0025` already do, as `NOT VALID`: new writes are enforced,
 * existing rows are not scanned during deployment.
 *
 * This asserts both halves. The constraint is in the catalog and still unvalidated, which is the
 * staged state; and the database itself refuses a cross-tenant child, which is the property the
 * write path had been carrying on its own.
 */
const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

/** Every constraint `0037` adds, by table. */
const CONSTRAINTS: Array<[table: string, name: string]> = [
  ['competitor_services', 'competitor_services_workspace_competitor_fk'],
  ['competitor_market_presence', 'competitor_market_presence_workspace_competitor_fk'],
  ['competitor_digital_presence', 'competitor_digital_presence_workspace_competitor_fk'],
  ['competitor_tech_claims', 'competitor_tech_claims_workspace_competitor_fk'],
  ['competitor_pricing_observations', 'competitor_pricing_observations_workspace_competitor_fk'],
  ['competitor_pricing_observations', 'competitor_pricing_observations_workspace_service_fk'],
  ['competitor_reviews', 'competitor_reviews_workspace_competitor_fk'],
  ['competitor_company_links', 'competitor_company_links_workspace_competitor_fk'],
  ['competitor_findings', 'competitor_findings_workspace_competitor_fk'],
  ['competitor_evidence_links', 'competitor_evidence_links_workspace_source_fk'],
  ['market_needs', 'market_needs_workspace_source_fk'],
  ['market_pains', 'market_pains_workspace_source_fk'],
];

integration('competitor tenant-qualified foreign keys', () => {
  const run = randomUUID().slice(0, 8);
  const workspaceA = `competitor-fk-a-${run}`;
  const workspaceB = `competitor-fk-b-${run}`;
  let pool: ReturnType<typeof import('../../api/_lib/db').getDbPool>;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('../../api/_lib/db');
    pool = db.getDbPool();
    await pool.query(
      `insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2), ($3, $3, $4)`,
      [workspaceA, `${workspaceA}@example.invalid`, workspaceB, `${workspaceB}@example.invalid`],
    );
    await pool.query(
      `insert into crm.competitors (id, workspace_id, display_name, name_ar, name_en) values
         ('competitor-own', $1, 'Own competitor', 'منافس', 'Own competitor'),
         ('competitor-foreign', $2, 'Foreign competitor', 'منافس', 'Foreign competitor')`,
      [workspaceA, workspaceB],
    );
  });

  afterAll(async () => {
    if (!pool) return;
    await pool.query('delete from crm.competitor_services where workspace_id like $1', [`competitor-fk-%`]);
    await pool.query('delete from crm.competitors where workspace_id like $1', [`competitor-fk-%`]);
    await pool.query('delete from crm.workspaces where id like $1', [`competitor-fk-%`]);
    const db = await import('../../api/_lib/db');
    await db.closeDbPool();
  });

  it.each(CONSTRAINTS)('%s carries %s as a staged foreign key', async (table, name) => {
    const found = await pool.query<{ contype: string; convalidated: boolean }>(
      `select contype, convalidated
         from pg_constraint
        where conrelid = $1::regclass
          and conname = $2`,
      [`crm.${table}`, name],
    );
    expect(found.rowCount).toBe(1);
    expect(found.rows[0].contype).toBe('f');
    // NOT VALID on purpose: the rule holds for every new write, and the historical rows are a
    // separate gated validation, as `0025` and `0035` did it.
    expect(found.rows[0].convalidated).toBe(false);
  });

  it('refuses a service attached to another workspace\'s competitor', async () => {
    await expect(
      pool.query(
        `insert into crm.competitor_services (id, workspace_id, competitor_id, name_en)
         values ('service-cross-tenant', $1, 'competitor-foreign', 'Cross tenant')`,
        [workspaceA],
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('accepts the same row when the competitor belongs to the workspace', async () => {
    await pool.query(
      `insert into crm.competitor_services (id, workspace_id, competitor_id, name_en)
       values ('service-own', $1, 'competitor-own', 'Own service')`,
      [workspaceA],
    );
    const found = await pool.query('select 1 from crm.competitor_services where id = $1', ['service-own']);
    expect(found.rowCount).toBe(1);
  });
});
