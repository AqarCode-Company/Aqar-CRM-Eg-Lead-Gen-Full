#!/usr/bin/env node
/**
 * Apply the versioned migrations in db/migrations to the database in DATABASE_URL.
 *
 * Each migration file is applied once and recorded in crm.schema_migrations, so this can run on
 * every deploy. Files ending in `.down.sql` are rollbacks and are never applied by this script.
 *
 *   node scripts/apply-migrations.mjs            # apply everything pending
 *   node scripts/apply-migrations.mjs --dry-run  # list what would be applied
 *
 * The whole run happens in one transaction per migration: a failure leaves the database at the
 * last applied version rather than halfway through.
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

// The same rule the data layer uses: a connection string that says sslmode=disable is a local
  // container without TLS, anything else gets TLS. CI runs against a throwaway container.
  const client = new pg.Client({
    connectionString: url,
    ssl: url.includes('sslmode=disable') ? undefined : { rejectUnauthorized: false },
  });
await client.connect();

try {
  await client.query('create schema if not exists crm');
  await client.query(`create table if not exists crm.schema_migrations (
    version    text primary key,
    applied_at timestamptz not null default now(),
    note       text
  )`);

  const applied = new Set(
    (await client.query('select version from crm.schema_migrations')).rows.map((row) => row.version),
  );

  const pending = files.filter((file) => !applied.has(file.replace(/\.sql$/, '')));
  if (!pending.length) {
    console.log(JSON.stringify({ host: new URL(url).hostname, applied: [], alreadyApplied: [...applied] }));
    await client.end();
    process.exit(0);
  }

  if (dryRun) {
    console.log(JSON.stringify({ host: new URL(url).hostname, wouldApply: pending, alreadyApplied: [...applied] }));
    await client.end();
    process.exit(0);
  }

  const appliedNow = [];
  for (const file of pending) {
    const version = file.replace(/\.sql$/, '');
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await client.query('begin');
    try {
      await client.query(sql);
      await client.query(
        `insert into crm.schema_migrations (version, note) values ($1, $2) on conflict (version) do nothing`,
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
      crmTables: tables.rows[0].n,
    }),
  );
} finally {
  await client.end();
}
