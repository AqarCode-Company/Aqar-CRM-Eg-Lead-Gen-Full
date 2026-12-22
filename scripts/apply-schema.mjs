#!/usr/bin/env node
/**
 * Apply db/schema.sql to the database in DATABASE_URL. Idempotent: every
 * statement is create ... if not exists.
 */
import fs from 'node:fs';
import pg from 'pg';
import { pgConnectionOptions } from '../api/_lib/pgConnectionOptions.js';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
const sql = fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
const client = new pg.Client(pgConnectionOptions(url));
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
