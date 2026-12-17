import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool, type PoolClient } from 'pg';
import {
  buildCompanyCursorPredicate,
  buildContactsCursorPredicate,
} from './db.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

let pool: Pool | undefined;
let client: PoolClient | undefined;

function db(): PoolClient {
  if (!client) throw new Error('PostgreSQL integration client was not initialized.');
  return client;
}

integration('PostgreSQL keyset cursor integration', () => {
  beforeAll(async () => {
    pool = new Pool({ connectionString: databaseUrl, max: 1 });
    client = await pool.connect();
    await db().query(`
      create temporary table cursor_test_contacts (
        id text primary key,
        full_name text
      ) on commit preserve rows;
      create temporary table cursor_test_companies (
        id text primary key,
        room_count integer
      ) on commit preserve rows;
    `);
    await db().query(
      'insert into cursor_test_contacts (id, full_name) values ($1,$2),($3,$4),($5,$6),($7,$8),($9,$10)',
      ['a', 'Alpha', 'b', 'Alpha', 'c', 'Beta', 'd', null, 'e', null],
    );
    await db().query(
      'insert into cursor_test_companies (id, room_count) values ($1,$2),($3,$4),($5,$6),($7,$8),($9,$10)',
      ['a', 10, 'b', 10, 'c', 20, 'd', null, 'e', null],
    );
  });

  afterAll(async () => {
    client?.release();
    await pool?.end();
  });

  it('continues ascending contact pages across duplicate sort values', async () => {
    const first = await db().query(
      'select id, full_name from cursor_test_contacts order by full_name asc nulls last, id asc limit 2',
    );
    expect(first.rows.map((row) => row.id)).toEqual(['a', 'b']);

    const predicate = buildContactsCursorPredicate('c.full_name', 'asc', 1, 2, 'Alpha');
    const next = await db().query(
      `select c.id, c.full_name from cursor_test_contacts c
        where ${predicate}
        order by c.full_name asc nulls last, c.id asc limit 2`,
      ['Alpha', 'b'],
    );
    expect(next.rows.map((row) => row.id)).toEqual(['c', 'd']);
  });

  it('continues descending contact pages and keeps NULL values last', async () => {
    const first = await db().query(
      'select id, full_name from cursor_test_contacts order by full_name desc nulls last, id desc limit 2',
    );
    expect(first.rows.map((row) => row.id)).toEqual(['c', 'b']);

    const predicate = buildContactsCursorPredicate('c.full_name', 'desc', 1, 2, 'Alpha');
    const next = await db().query(
      `select c.id, c.full_name from cursor_test_contacts c
        where ${predicate}
        order by c.full_name desc nulls last, c.id desc limit 3`,
      ['Alpha', 'b'],
    );
    expect(next.rows.map((row) => row.id)).toEqual(['a', 'e', 'd']);
  });

  it('advances within the NULL bucket using the deterministic ID tie-breaker', async () => {
    const predicate = buildContactsCursorPredicate('c.full_name', 'asc', 1, 1, null);
    const next = await db().query(
      `select c.id from cursor_test_contacts c
        where ${predicate}
        order by c.full_name asc nulls last, c.id asc`,
      ['d'],
    );
    expect(next.rows.map((row) => row.id)).toEqual(['e']);
  });

  it('advances a company cursor within the NULL bucket without a placeholder gap', async () => {
    const predicate = buildCompanyCursorPredicate('c.room_count', 'asc', 1, 1, null);
    const next = await db().query(
      `select c.id from cursor_test_companies c
        where ${predicate}
        order by c.room_count asc nulls last, c.id asc`,
      ['d'],
    );
    expect(next.rows.map((row) => row.id)).toEqual(['e']);
  });

  it('uses numeric company sort values and a stable ID tie-breaker', async () => {
    const first = await db().query(
      'select id, room_count from cursor_test_companies order by room_count asc nulls last, id asc limit 2',
    );
    expect(first.rows.map((row) => row.id)).toEqual(['a', 'b']);

    const predicate = buildCompanyCursorPredicate('c.room_count', 'asc', 1, 2, 10);
    const next = await db().query(
      `select c.id, c.room_count from cursor_test_companies c
        where ${predicate}
        order by c.room_count asc nulls last, c.id asc limit 2`,
      [10, 'b'],
    );
    expect(next.rows.map((row) => row.id)).toEqual(['c', 'd']);
  });
});
