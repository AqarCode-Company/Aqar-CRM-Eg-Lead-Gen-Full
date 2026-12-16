import fs from 'node:fs';
import pg from 'pg';

const types = fs.readFileSync('/home/sandbox/aqar/src/types/crm.ts', 'utf8');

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

const snake = (f) => (f === 'ownerId' ? 'owner_id' : f.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()));

const url = fs.readFileSync('/home/sandbox/.neon/dburl', 'utf8').trim();
const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();

let problems = 0;
for (const [iface, table] of Object.entries(MAP)) {
  const fields = interfaces[iface];
  if (!fields) { console.log('NO INTERFACE', iface); continue; }
  const cols = new Set((await c.query(
    "select column_name from information_schema.columns where table_schema='crm' and table_name=$1", [table],
  )).rows.map((r) => r.column_name));
  const missing = fields.map(snake).filter((col) => !cols.has(col) && !(table === 'workspaces' && col === 'workspace_id'));
  const extra = [...cols].filter((col) => !fields.map(snake).includes(col) && col !== 'workspace_id');
  if (missing.length) problems++;
  console.log(`${iface} -> ${table}: ${fields.length} fields, missing columns: ${missing.join(', ') || 'none'}${extra.length ? ' | db-only: ' + extra.join(', ') : ''}`);
}
console.log(problems ? `\n${problems} interfaces with unmapped fields` : '\nEvery field the app models has a column');
await c.end();
