#!/usr/bin/env node
/**
 * Apply db/schema.sql to the database in DATABASE_URL. Idempotent: every
 * statement is create ... if not exists.
 */
import fs from 'node:fs';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
const sql = fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
const parsedUrl = new URL(url);
const sslMode = parsedUrl.searchParams.get('sslmode');
const isLoopback = ['localhost', '127.0.0.1', '::1'].includes(parsedUrl.hostname);
// Remote PostgreSQL connections must validate the server certificate.
const ssl = sslMode === 'disable' || (!sslMode && isLoopback) ? false : { rejectUnauthorized: true };
const client = new pg.Client({ connectionString: url, ssl });
await client.connect();
const host = new URL(url).hostname;
await client.query(sql);
const tables = await client.query("select count(*)::int n from information_schema.tables where table_schema='crm'");
const indexes = await client.query("select count(*)::int n from pg_indexes where schemaname='crm'");
const existing = await client.query(`select table_name from information_schema.tables where table_schema='public' order by 1`);
console.log(JSON.stringify({
  host,
  crmTables: tables.rows[0].n,
  crmIndexes: indexes.rows[0].n,
  publicTables: existing.rows.map((row) => row.table_name),
}));
await client.end();
