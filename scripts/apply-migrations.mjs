#!/usr/bin/env node
/**
 * Apply versioned migrations in db/migrations to DATABASE_URL.
 *
 * Each migration is applied once and recorded in crm.schema_migrations. Down migrations are never
 * applied. Every migration and its ledger row commit together. Transaction-scoped advisory locks
 * serialize each migration safely through Neon transaction poolers.
 *
 *   node scripts/apply-migrations.mjs            # apply everything pending
 *   node scripts/apply-migrations.mjs --dry-run  # read and list pending migrations without writes
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(here, '..', 'db', 'migrations');
const dryRun = process.argv.includes('--dry-run');

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set; nothing was applied.');
  process.exit(1);
}

const files = fs
  .readdirSync(migrationsDir)
  .filter((name) => name.endsWith('.sql') && !name.endsWith('.down.sql'))
  .sort();

if (!files.length) {
  console.error('No migration files found in db/migrations.');
  process.exit(1);
}

const parsedUrl = new URL(url);
const isLoopback = ['localhost', '127.0.0.1', '::1'].includes(parsedUrl.hostname);
const sslMode = parsedUrl.searchParams.get('sslmode');
const client = new pg.Client({
  connectionString: url,
  // Keep local disposable databases usable; verify every remote server certificate.
  ssl: sslMode === 'disable' || (!sslMode && isLoopback)
    ? false
    : { rejectUnauthorized: true },
});
await client.connect();

try {
  const ledger = await client.query(
    "select to_regclass('crm.schema_migrations') is not null as exists",
  );
  const ledgerExists = ledger.rows[0].exists;

  if (dryRun && !ledgerExists) {
    console.log(
      JSON.stringify({
        host: new URL(url).hostname,
        applied: [],
        wouldApply: files,
        ledgerExists: false,
      }),
    );
  } else {
    if (!ledgerExists) {
      await client.query('create schema if not exists crm');
      await client.query(`create table if not exists crm.schema_migrations (
        version    text primary key,
        applied_at timestamptz not null default now(),
        note       text
      )`);
    }

    const applied = new Set(
      (await client.query('select version from crm.schema_migrations')).rows.map((row) => row.version),
    );
    const pending = files.filter((file) => !applied.has(file.replace(/\.sql$/, '')));

    if (dryRun) {
      console.log(
        JSON.stringify({
          host: new URL(url).hostname,
          applied: [],
          wouldApply: pending,
          alreadyApplied: [...applied].sort(),
          ledgerExists: true,
        }),
      );
    } else {
      const appliedNow = [];
      const skippedAfterLock = [];

      for (const file of pending) {
        const version = file.replace(/\.sql$/, '');
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
        await client.query('begin');
        try {
          await client.query('select pg_advisory_xact_lock($1, $2)', [811194, 1]);
          const current = await client.query(
            'select 1 from crm.schema_migrations where version = $1',
            [version],
          );

          if (current.rowCount > 0) {
            await client.query('commit');
            skippedAfterLock.push(version);
            continue;
          }

          await client.query(sql);
          // 0001 creates this ledger and records itself, so the runner's own row can already
          // exist by the time the migration body commits. Keep whichever note got there first.
          await client.query(
            `insert into crm.schema_migrations (version, note) values ($1, $2)
             on conflict (version) do nothing`,
            [version, 'applied by scripts/apply-migrations.mjs'],
          );
          await client.query('commit');
          appliedNow.push(version);
        } catch (error) {
          await client.query('rollback').catch(() => undefined);
          throw new Error(`${version} failed and was rolled back: ${error.message}`);
        }
      }

      const tables = await client.query(
        "select count(*)::int as n from information_schema.tables where table_schema = 'crm'",
      );
      console.log(
        JSON.stringify({
          host: new URL(url).hostname,
          applied: appliedNow,
          skippedAfterLock,
          crmTables: tables.rows[0].n,
        }),
      );
    }
  }
} finally {
  await client.end();
}
