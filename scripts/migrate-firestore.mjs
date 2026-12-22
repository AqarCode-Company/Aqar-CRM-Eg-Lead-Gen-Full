#!/usr/bin/env node
/**
 * Copy the CRM's data from Firestore into PostgreSQL (Neon).
 *
 * Reads the JSON produced by scripts/dump-firestore.py, keeps every document id
 * exactly as it was (so links, reference-data ids and governorate grouping keep
 * working), and upserts each document into its table. Re-running it is safe:
 * every insert is an upsert on the primary key.
 *
 * Usage:
 *   node scripts/migrate-firestore.mjs <firestore_dump.json> [--dry-run]
 */
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { pgConnectionOptions } from '../api/_lib/pgConnectionOptions.js';

const COLLECTIONS = {
  workspaces: { table: 'workspaces', scope: 'id' },
  sectors: { table: 'sectors', scope: 'workspace_id' },
  countries: { table: 'countries', scope: 'workspace_id' },
  regions: { table: 'regions', scope: 'workspace_id' },
  pipelineStages: { table: 'pipeline_stages', scope: 'workspace_id' },
  sources: { table: 'sources', scope: 'workspace_id' },
  tags: { table: 'tags', scope: 'workspace_id' },
  companies: { table: 'companies', scope: 'workspace_id' },
  contacts: { table: 'contacts', scope: 'workspace_id' },
  opportunities: { table: 'opportunities', scope: 'workspace_id' },
  activities: { table: 'activities', scope: 'workspace_id' },
  attachments: { table: 'attachments', scope: 'workspace_id' },
  importBatches: { table: 'import_batches', scope: 'workspace_id' },
  importRows: { table: 'import_rows', scope: 'workspace_id' },
  mappingTemplates: { table: 'mapping_templates', scope: 'workspace_id' },
  savedViews: { table: 'saved_views', scope: 'workspace_id' },
  apiTokens: { table: 'api_tokens', scope: 'workspace_id' },
  auditLogs: { table: 'audit_logs', scope: 'workspace_id' },
};

const jsonPath = process.argv[2];
const dryRun = process.argv.includes('--dry-run');
if (!jsonPath) {
  console.error('Usage: node scripts/migrate-firestore.mjs <firestore_dump.json> [--dry-run]');
  process.exit(1);
}

function toSnake(field) {
  if (field === 'ownerId') return 'workspace_id';
  return field.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

function normalizeValue(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object' && !Array.isArray(value)) {
    if ('__ts' in value) return value.__ts;
    if ('__ref' in value) return String(value.__ref).split('/').pop();
    if ('__bytes' in value) return null;
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return value.map((item) => normalizeValue(item));
  return value;
}

const dburl = process.env.DATABASE_URL || fs.readFileSync('/home/sandbox/.neon/dburl', 'utf8').trim();
const client = new pg.Client(pgConnectionOptions(dburl));

const dump = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
await client.connect();

const columnsByTable = new Map();
async function columnsFor(table) {
  if (columnsByTable.has(table)) return columnsByTable.get(table);
  const result = await client.query(
    `select column_name from information_schema.columns where table_schema='crm' and table_name=$1`,
    [table],
  );
  const set = new Set(result.rows.map((row) => row.column_name));
  columnsByTable.set(table, set);
  return set;
}

const skippedFields = new Map();
const report = [];

async function upsert(collection, workspaceId, doc) {
  const mapping = COLLECTIONS[collection];
  if (!mapping) {
    skippedFields.set(`collection:${collection}`, Infinity);
    return false;
  }
  const columns = await columnsFor(mapping.table);
  const record = {};
  for (const [field, value] of Object.entries(doc.fields ?? {})) {
    if (field === 'id') continue;
    let column = toSnake(field);
    // The workspace document's ownerId is the workspace's own id column.
    if (column === 'workspace_id' && !columns.has('workspace_id') && columns.has('owner_id')) {
      column = 'owner_id';
    }
    if (!columns.has(column)) {
      const key = `${collection}.${field}`;
      skippedFields.set(key, (skippedFields.get(key) ?? 0) + 1);
      continue;
    }
    record[column] = normalizeValue(value);
  }
  record.id = String(doc.__id);
  if (mapping.scope === 'workspace_id') record.workspace_id = workspaceId;

  const names = Object.keys(record);
  const values = names.map((name) => record[name]);
  const placeholders = values.map((_value, index) => `$${index + 1}`);
  const updates = names
    .filter((name) => name !== 'id')
    .map((name) => `${name} = excluded.${name}`);
  const sql = `insert into crm.${mapping.table} (${names.join(', ')})
               values (${placeholders.join(', ')})
               ${updates.length ? `on conflict (id) do update set ${updates.join(', ')}` : 'on conflict (id) do nothing'}`;
  if (!dryRun) await client.query(sql, values);
  return true;
}

async function walk(collection, docs, workspaceId) {
  let count = 0;
  for (const doc of docs) {
    const ok = await upsert(collection, workspaceId, doc);
    if (ok) count += 1;
    for (const [sub, subDocs] of Object.entries(doc.__subcollections ?? {})) {
      await walk(sub, subDocs, workspaceId ?? doc.__id);
    }
  }
  return count;
}

if (!dryRun) await client.query('begin');

for (const [collection, docs] of Object.entries(dump)) {
  // A workspace document is also the workspace row; its subcollections are the
  // CRM collections for that workspace.
  const workspaceId = collection === 'workspaces' ? null : null;
  let count = 0;
  for (const doc of docs) {
    const ok = await upsert(collection, workspaceId ?? doc.__id, doc);
    if (ok) count += 1;
    for (const [sub, subDocs] of Object.entries(doc.__subcollections ?? {})) {
      count += await walk(sub, subDocs, doc.__id);
    }
  }
  report.push({ collection, migrated: count, source: countDocs(docs) });
}

function countDocs(docs) {
  let total = docs.length;
  for (const doc of docs) {
    for (const subDocs of Object.values(doc.__subcollections ?? {})) {
      total += countDocs(subDocs);
    }
  }
  return total;
}

// Row counts as they now stand in Postgres, per table.
const counts = [];
for (const [collection, mapping] of Object.entries(COLLECTIONS)) {
  const result = await client.query(`select count(*)::int as count from crm.${mapping.table}`);
  counts.push({ collection, table: mapping.table, rows: result.rows[0].count });
}

if (!dryRun) await client.query('commit');
await client.end();

console.log(dryRun ? 'DRY RUN — nothing written' : 'Migration committed');
console.table(report);
console.table(counts);
if (skippedFields.size) {
  console.log('\nFields with no matching column (not migrated):');
  for (const [key, count] of skippedFields) {
    console.log(`  ${key}${Number.isFinite(count) ? ` ×${count}` : ''}`);
  }
}
