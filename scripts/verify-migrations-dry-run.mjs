import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { requireMigrationScope } from './migration-scope.mjs';
import { pgConnectionOptions } from '../api/_lib/pgConnectionOptions.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = path.join(root, 'db', 'migrations');
const migrations = fs
  .readdirSync(migrationsDir)
  .filter((name) => name.endsWith('.sql') && !name.endsWith('.down.sql'))
  .sort();
requireMigrationScope(migrations);
const connectionString = process.env.DATABASE_URL;

assert.ok(connectionString, 'DATABASE_URL is required for this disposable-database check');

const client = new pg.Client(pgConnectionOptions(connectionString));

await client.connect();
try {
  const before = await client.query(
    "select to_regclass('crm.schema_migrations') is not null as exists",
  );
  assert.equal(before.rows[0].exists, false, 'dry-run test requires a fresh disposable database');

  const result = spawnSync(
    process.execPath,
    [path.join(root, 'scripts', 'apply-migrations.mjs'), '--dry-run'],
    { cwd: root, env: process.env, encoding: 'utf8' },
  );
  assert.equal(result.status, 0, result.stderr || 'migration dry-run failed');

  const report = JSON.parse(result.stdout);
  assert.deepEqual(report.wouldApply, migrations);
  assert.equal(report.ledgerExists, false);

  const after = await client.query(
    "select to_regclass('crm.schema_migrations') is not null as exists",
  );
  assert.equal(after.rows[0].exists, false, 'dry-run created migration metadata in the database');

  console.log(`Read-only migration dry-run verified for ${migrations.length} migration(s).`);
} finally {
  await client.end();
}
