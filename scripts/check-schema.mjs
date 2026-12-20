#!/usr/bin/env node
/**
 * Compare the interfaces in src/types/crm.ts with the live columns in the crm schema.
 *
 * Read-only: it selects column names and nothing else. It needs DATABASE_URL like every other database
 * script, so it runs in CI and on any machine instead of only where a hand-written path happened to exist.
 *
 *   DATABASE_URL="..." node scripts/check-schema.mjs
 *
 * It prints a line per interface and exits non-zero when an interface has fields with no column. Columns
 * that exist in the database but not in the app model are reported as information, not as a failure.
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const typesPath = fileURLToPath(new URL('../src/types/crm.ts', import.meta.url));
const types = fs.readFileSync(typesPath, 'utf8');

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set; no database was contacted.');
  process.exit(2);
}

// Parse `export interface X { ... }` blocks into field name lists.
const interfaces = {};
const re = /export interface (\w+) \{([\s\S]*?)\n\}/g;
let m;
while ((m = re.exec(types))) {
  const name = m[1];
  const body = m[2];
  const fields = [];
  for (const line of body.split('\n')) {
    const f = /^\s{2}(\w+)\??:/.exec(line);
    if (f) fields.push(f[1]);
  }
  interfaces[name] = fields;
}

const MAP = {
  Workspace: 'workspaces',
  Sector: 'sectors',
  Country: 'countries',
  Region: 'regions',
  PipelineStage: 'pipeline_stages',
  Source: 'sources',
  Tag: 'tags',
  Company: 'companies',
  Contact: 'contacts',
  Opportunity: 'opportunities',
  Activity: 'activities',
  Attachment: 'attachments',
  ImportBatch: 'import_batches',
  ImportRow: 'import_rows',
  MappingTemplate: 'mapping_templates',
  SavedView: 'saved_views',
  ApiToken: 'api_tokens',
  AuditLog: 'audit_logs',
};

// ownerId is the client name for the tenant column, which is workspace_id everywhere except the
// workspaces row itself (owner_id). api/_lib/db.ts toSnake() makes the same mapping.
const snake = (f, table) =>
  f === 'ownerId'
    ? table === 'workspaces'
      ? 'owner_id'
      : 'workspace_id'
    : f.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());

// Same SSL rule as the other database scripts: honour sslmode, and never verify against a loopback server.
const parsed = new URL(url);
const sslMode = parsed.searchParams.get('sslmode');
const isLoopback = ['localhost', '127.0.0.1', '::1'].includes(parsed.hostname);
const ssl = sslMode === 'disable' || (!sslMode && isLoopback) ? false : { rejectUnauthorized: false };

const client = new pg.Client({ connectionString: url, ssl });
await client.connect();

let problems = 0;
try {
  for (const [iface, table] of Object.entries(MAP)) {
    const fields = interfaces[iface];
    if (!fields) {
      console.log('NO INTERFACE', iface);
      problems++;
      continue;
    }
    const columns = new Set(
      (
        await client.query(
          "select column_name from information_schema.columns where table_schema = 'crm' and table_name = $1",
          [table],
        )
      ).rows.map((row) => row.column_name),
    );
    const mapped = fields.map((field) => snake(field, table));
    const missing = mapped.filter((col) => !columns.has(col) && !(table === 'workspaces' && col === 'workspace_id'));
    const extra = [...columns].filter((col) => !mapped.includes(col) && col !== 'workspace_id');
    if (missing.length) problems++;
    console.log(
      `${iface} -> ${table}: ${fields.length} fields, missing columns: ${missing.join(', ') || 'none'}` +
        (extra.length ? ` | db-only: ${extra.join(', ')}` : ''),
    );
  }
} finally {
  await client.end();
}

console.log(problems ? `\n${problems} interfaces with unmapped fields` : '\nEvery field the app models has a column');
process.exit(problems ? 1 : 0);
