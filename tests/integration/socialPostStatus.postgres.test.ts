import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

integration('social post status vocabulary (PostgreSQL)', () => {
  let pool: ReturnType<typeof import('../../api/_lib/db').getDbPool>;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    const db = await import('../../api/_lib/db');
    pool = db.getDbPool();
  });

  afterAll(async () => {
    const db = await import('../../api/_lib/db');
    await db.closeDbPool();
  });

  it('accepts the publishing claim state written by the publisher', async () => {
    // The claim in socialPublish.ts writes status = 'publishing'; the schema must allow it.
    const constraints = await pool.query<{ def: string }>(
      `select pg_get_constraintdef(oid) as def
         from pg_constraint
        where conrelid = 'crm.social_posts'::regclass
          and contype = 'c'
          and pg_get_constraintdef(oid) like '%in_review%'`,
    );
    expect(constraints.rows).toHaveLength(1);
    expect(constraints.rows[0].def).toContain('publishing');
  });
});
