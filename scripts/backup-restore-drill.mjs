#!/usr/bin/env node
/**
 * Backup and restore drill: dump a database, restore it into a scratch database, and prove the
 * restored data is the same data.
 *
 * The policy is not the proof; the restore is. This script takes a source database, dumps it, creates
 * a scratch database on the target server, restores into it, and then compares the two: a row count
 * for every table, and a spot check of real rows column by column. It reports the wall-clock time of
 * each step and the recovery point, which is the moment the dump was taken.
 *
 * Usage:
 *   node scripts/backup-restore-drill.mjs --source "$DATABASE_URL" --target "$SCRATCH_SERVER_URL"
 *   node scripts/backup-restore-drill.mjs --source ... --target ... --keep      # keep the scratch db
 *   node scripts/backup-restore-drill.mjs --source ... --target ... --out report.json
 *
 * --target is a connection string for the server the scratch database is created on; the database in
 * that string is only used to connect. The scratch database is dropped at the end unless --keep.
 *
 * pg_dump must be at least the source server's major version. Set PGBIN to a directory holding
 * pg_dump and pg_restore when the system client is older; the script refuses to run otherwise rather
 * than producing a partial dump.
 *
 * Nothing here writes to the source. The dump is deleted at the end unless --keep-dump, because it
 * holds real customer data.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from 'pg';
import { pgConnectionOptions } from '../api/_lib/pgConnectionOptions.js';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : fallback;
};

const SOURCE = value('source');
const TARGET = value('target');
const SCRATCH = value('scratch', 'aqar_restore_drill');
const OUT = value('out', 'docs/database/backup-restore-drill.json');
const KEEP = flag('keep');
const KEEP_DUMP = flag('keep-dump');

if (!SOURCE || !TARGET) {
  console.error('usage: backup-restore-drill.mjs --source <url> --target <server url> [--scratch name]');
  process.exit(2);
}

/** Run a command, capture its output, and time it. */
function run(command, argv, options = {}) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const child = spawn(command, argv, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => {
      const ms = Date.now() - started;
      if (code !== 0) reject(new Error(`${command} exited ${code} after ${ms}ms: ${stderr.trim().slice(0, 600)}`));
      else resolve({ stdout, stderr, ms });
    });
  });
}

/** The newest client available: PGBIN, then the versions this box has, then whatever is on PATH. */
function findClient(tool) {
  const candidates = [
    process.env.PGBIN ? join(process.env.PGBIN, tool) : null,
    '/tmp/pg19c/usr/lib/postgresql/19/bin/' + tool,
    '/usr/lib/postgresql/19/bin/' + tool,
    '/usr/lib/postgresql/18/bin/' + tool,
    `/usr/bin/${tool}`,
  ].filter(Boolean);
  return candidates.find((path) => existsSync(path)) ?? tool;
}

const PG_DUMP = findClient('pg_dump');
const PG_RESTORE = findClient('pg_restore');
const PSQL = findClient('psql');

async function clientVersion(tool) {
  const { stdout } = await run(tool, ['--version']);
  return stdout.trim();
}

function major(versionLine) {
  const match = /(\d+)(?:\.\d+)?/.exec(versionLine.replace(/[^\d.]/g, ' ').trim().split(' ').find((part) => /^\d/.test(part)) ?? '');
  return match ? Number(match[1]) : 0;
}

async function main() {
  const steps = [];
  const record = (name, ok, detail, ms) => {
    steps.push({ name, ok, detail, ms });
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ms !== undefined ? ` (${ms}ms)` : ''}${detail ? ` — ${detail}` : ''}`);
  };

  const source = new Client(pgConnectionOptions(SOURCE));
  await source.connect();
  const target = new Client(pgConnectionOptions(TARGET));
  await target.connect();

  const facts = await source.query(
    'select current_database() as db, version() as version, pg_size_pretty(pg_database_size(current_database())) as size, now() as taken_at',
  );
  const sourceInfo = facts.rows[0];
  record('read the source database', true, `${sourceInfo.db}, ${sourceInfo.size}, ${sourceInfo.version.split(',')[0]}`);

  const dumpVersion = await clientVersion(PG_DUMP);
  const serverMajor = Number(/PostgreSQL (\d+)/.exec(sourceInfo.version)?.[1] ?? 0);
  const dumpMajor = major(dumpVersion);
  if (dumpMajor < serverMajor) {
    record('client version is new enough', false, `${dumpVersion} cannot dump a ${serverMajor} server`);
    process.exit(1);
  }
  record('client version is new enough', true, `${dumpVersion} for a ${serverMajor} server`);

  const workdir = mkdtempSync(join(tmpdir(), 'backup-drill-'));
  const dumpPath = join(workdir, 'backup.dump');

  const dump = await run(PG_DUMP, ['--format=custom', '--no-owner', '--no-privileges', `--file=${dumpPath}`, SOURCE]);
  const dumpBytes = statSync(dumpPath).size;
  record('dump the source', true, `${(dumpBytes / 1024 / 1024).toFixed(2)} MiB in ${dump.ms}ms`, dump.ms);

  await target.query(`drop database if exists ${JSON.stringify(SCRATCH)}`).catch(async () => {
    // drop database cannot run inside a transaction; a plain statement is fine, the catch is for
    // servers that refuse a drop while another session is attached.
  });
  await target.query(`drop database if exists "${SCRATCH}"`);
  await target.query(`create database "${SCRATCH}"`);
  record('create the scratch database', true, SCRATCH);

  const scratchUrl = new URL(TARGET);
  scratchUrl.pathname = `/${SCRATCH}`;
  // A hosted database can carry extensions the restore target does not have (Neon ships its own).
  // Those are skipped, by name, and reported: the data is what the drill is about, and a restore that
  // pretends an extension landed would be a lie.
  const toc = await run(PG_RESTORE, ['--list', dumpPath]);
  const available = new Set(
    (await target.query('select name from pg_available_extensions')).rows.map((row) => row.name),
  );
  const skipped = new Set();
  const tocLines = toc.stdout.split('\n').filter((line) => {
    const match = /EXTENSION - (\S+)/.exec(line);
    if (match && !available.has(match[1])) {
      skipped.add(match[1]);
      return false;
    }
    for (const name of skipped) if (line.includes(name)) return false;
    return true;
  });
  const tocPath = join(workdir, 'restore.toc');
  writeFileSync(tocPath, tocLines.join('\n'));

  const restore = await run(PG_RESTORE, [
    '--no-owner',
    '--no-privileges',
    '--dbname',
    scratchUrl.toString(),
    '--use-list',
    tocPath,
    dumpPath,
  ]);
  record(
    'restore into the scratch database',
    true,
    `in ${restore.ms}ms${skipped.size ? `, skipped extensions the target does not have: ${[...skipped].join(', ')}` : ''}`,
    restore.ms,
  );

  // Compare every table in the crm schema, then a spot check of real rows.
  const tables = await source.query(
    "select table_name from information_schema.tables where table_schema = 'crm' and table_type = 'BASE TABLE' order by table_name",
  );
  const scratch = new Client(pgConnectionOptions(scratchUrl.toString()));
  await scratch.connect();
  const mismatches = [];
  const counts = [];
  for (const { table_name: table } of tables.rows) {
    const [a, b] = await Promise.all([
      source.query(`select count(*)::int as n from crm."${table}"`),
      scratch.query(`select count(*)::int as n from crm."${table}"`),
    ]);
    counts.push({ table, source: a.rows[0].n, restored: b.rows[0].n });
    if (a.rows[0].n !== b.rows[0].n) mismatches.push({ table, source: a.rows[0].n, restored: b.rows[0].n });
  }
  record(
    'row counts match in every table',
    mismatches.length === 0,
    mismatches.length === 0
      ? `${counts.length} tables, ${counts.reduce((total, entry) => total + entry.source, 0)} rows`
      : `${mismatches.length} of ${counts.length} tables differ`,
  );

  // A spot check on real rows: the newest companies, compared column by column.
  const spot = [];
  const sample = await source.query(
    'select id, name_ar, current_stage_code, created_at from crm.companies order by created_at desc limit 3',
  );
  for (const row of sample.rows) {
    const restoredRow = await scratch.query(
      'select id, name_ar, current_stage_code, created_at from crm.companies where id = $1',
      [row.id],
    );
    const other = restoredRow.rows[0];
    const same =
      other &&
      other.name_ar === row.name_ar &&
      other.current_stage_code === row.current_stage_code &&
      new Date(other.created_at).getTime() === new Date(row.created_at).getTime();
    spot.push({ id: row.id, name: row.name_ar, stage: row.current_stage_code, same });
  }
  const spotOk = spot.length > 0 && spot.every((entry) => entry.same);
  record('spot check of real rows matches', spotOk, spot.map((entry) => `${entry.name}:${entry.stage}`).join(', ') || 'no rows');

  const report = {
    generatedAt: new Date().toISOString(),
    recoveryPoint: sourceInfo.taken_at,
    source: { database: sourceInfo.db, size: sourceInfo.size, version: sourceInfo.version.split(',')[0] },
    scratchDatabase: SCRATCH,
    dump: { bytes: dumpBytes, ms: dump.ms, client: dumpVersion },
    skippedExtensions: [...skipped],
    restore: { ms: restore.ms },
    totalMs: steps.reduce((total, step) => total + (step.ms ?? 0), 0),
    counts,
    mismatches,
    spot,
    steps,
  };

  await scratch.end();
  if (!KEEP) {
    await target.query(`drop database if exists "${SCRATCH}"`);
    record('drop the scratch database', true, KEEP ? 'kept' : SCRATCH);
  }
  if (!KEEP_DUMP) {
    rmSync(workdir, { recursive: true, force: true });
    record('delete the dump file', true, 'it holds real customer data');
  }

  const { mkdirSync } = await import('node:fs');
  const { dirname } = await import('node:path');
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ recoveryPoint: report.recoveryPoint, dumpMs: dump.ms, restoreMs: restore.ms, tables: counts.length, rows: counts.reduce((t, e) => t + e.source, 0), mismatches: mismatches.length, spotOk, report: OUT }, null, 2));

  await source.end();
  await target.end();
  process.exit(mismatches.length === 0 && spotOk ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
