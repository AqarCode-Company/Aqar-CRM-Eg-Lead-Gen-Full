#!/usr/bin/env node
/**
 * Generate the API contract from the code that actually serves it.
 *
 * The application is not a REST API with a path per resource. It is one authenticated endpoint,
 * POST /api/db/<action>, with a fixed set of actions, each with its own inputs and statuses. That
 * shape was documented by hand once and the document drifted into describing an API that does not
 * exist (PATCH /opportunities/{id}, "backed by Firebase Firestore"). So the action list, the inputs,
 * the auth rule and the statuses are read out of api/_lib/db.ts here, and only the conventions that
 * are not in the types - the envelope, the error codes, pagination, the write transaction - are
 * written by hand, in docs/architecture/api-contract-conventions.md.
 *
 *   node scripts/generate-api-contract.mjs
 *
 * Output: docs/architecture/api-contract.json (machine) and docs/architecture/api-contract.md (readable).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const DB = 'api/_lib/db.ts';
const source = readFileSync(DB, 'utf8');

/** The fields of a TypeScript interface declared in db.ts. */
/**
 * A markdown table cell. The backslash has to be escaped before the pipe: otherwise a value ending
 * in a backslash escapes the pipe that closes its own cell.
 */
function escapeCell(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function interfaceFields(name) {
  const match = new RegExp(`interface ${name} \\{([\\s\\S]*?)\\n\\}`).exec(source);
  if (!match) return null;
  return match[1]
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('//') && !line.startsWith('/*') && !line.startsWith('*'))
    .map((line) => {
      const field = /^(\w+)(\??):\s*(.+?);?$/.exec(line);
      return field ? { name: field[1], required: field[2] !== '?', type: field[3].trim() } : null;
    })
    .filter(Boolean);
}

/** Every action the endpoint answers, with what the code says about it. */
function actions() {
  const switchStart = source.indexOf('switch (action) {');
  const switchEnd = source.indexOf('default:', switchStart);
  const block = source.slice(switchStart, switchEnd);

  // Each `case 'x':` opens a group; the group runs until the next `case` or the group that follows.
  const parts = block.split(/\n\s*case '([a-z0-9-]+)':/).slice(1);
  // A label with no body is a fall-through: it runs the next label's body, so that body decides its
  // auth class and its statuses. Without this every label but the last in a group is documented as
  // token-callable when the shared body returns 403 to a token.
  for (let index = parts.length - 2; index >= 0; index -= 2) {
    if (!parts[index + 1]?.trim() && parts[index + 3] !== undefined) parts[index + 1] = parts[index + 3];
  }
  const found = [];
  for (let index = 0; index < parts.length; index += 2) {
    const name = parts[index];
    const body = parts[index + 1] ?? '';
    const handler = /return await (\w+)\(/.exec(body)?.[1] ?? null;
    const literalStatus = /return \{ status: (\d{3})/.exec(body)?.[1] ?? null;
    const bodyType = /payload as ([\w&{ }\s:]+?)\)/.exec(body)?.[1]?.trim() ?? null;
    const typeName = bodyType ? /^(\w+)/.exec(bodyType)?.[1] : null;
    const refusesToken = /if \(tokenId\) return \{ status: 403/.test(body);
    const requiresSession = /Use a signed-in CRM session\./.test(body);
    const open = /handlePublic\w+\(/.test(body);
    const tokenOnly = /Proposals are submitted with an API token/.test(body);
    const statuses = new Set(
      [...body.matchAll(/status: (\d{3})/g)].map((match) => Number(match[1])),
    );
    found.push({
      action: name,
      handler,
      auth: open ? 'public' : tokenOnly ? 'api-token' : refusesToken || requiresSession ? 'session' : 'session-or-api-token',
      requestBody: typeName && typeName !== 'Record' ? { type: typeName, fields: interfaceFields(typeName) } : null,
      documentedStatuses: [...statuses].sort(),
      literalStatus: literalStatus ? Number(literalStatus) : null,
    });
  }
  return found;
}

/** The HTTP surface: the routes as they are mounted, from the adapters. */
function routes() {
  const server = readFileSync('server.ts', 'utf8');
  const found = [];
  for (const match of server.matchAll(/app\.(get|post|all)\('([^']+)'/g)) {
    found.push({ method: match[1].toUpperCase(), path: match[2], adapter: 'server.ts (Express)' });
  }
  return found;
}

/** Collections the generic query/write actions accept, and how each is scoped. */
function collections() {
  const block = /const COLLECTIONS: Record<string, \{ table: string; scope: 'workspace_id' \| 'id' \}> = \{([\s\S]*?)\n\};/.exec(source)?.[1] ?? '';
  return [...block.matchAll(/(\w+): \{ table: '(\w+)', scope: '(\w+)' \}/g)].map((match) => ({
    collection: match[1],
    table: match[2],
    scope: match[3],
  }));
}

const contract = {
  generatedAt: new Date().toISOString(),
  generatedFrom: DB,
  transport: {
    base: '/api/db',
    method: 'POST',
    contentType: 'application/json',
    authorization: 'Bearer <Firebase ID token> or Bearer <aqc_... API token>',
  },
  routes: routes(),
  actions: actions(),
  collections: collections(),
};

mkdirSync(dirname('docs/architecture/api-contract.json'), { recursive: true });
writeFileSync('docs/architecture/api-contract.json', JSON.stringify(contract, null, 2));

const byAuth = contract.actions.reduce((acc, action) => {
  acc[action.auth] = (acc[action.auth] ?? 0) + 1;
  return acc;
}, {});

const lines = [];
lines.push('# API contract: generated surface', '');
lines.push(`Generated ${contract.generatedAt} from \`${DB}\`. Do not edit this file by hand: run`);
lines.push('`pnpm run contract:api`. The conventions that are not in the types - the envelope, the error');
lines.push('codes, pagination, the write transaction, rate limits - are hand-written in');
lines.push('[`api-contract-conventions.md`](./api-contract-conventions.md).', '');
lines.push('## Transport', '');
lines.push('| | |');
lines.push('| --- | --- |');
lines.push(`| Endpoint | \`POST ${contract.transport.base}/<action>\` |`);
lines.push(`| Content type | \`${contract.transport.contentType}\` |`);
lines.push(`| Authorization | ${contract.transport.authorization} |`);
lines.push(`| Actions | ${contract.actions.length} |`);
lines.push(
  `| Auth rule | ${Object.entries(byAuth)
    .map(([mode, count]) => `${count} ${mode}`)
    .join(', ')} |`,
);
lines.push('');
lines.push('## HTTP routes as mounted', '');
lines.push('| Method | Path | Adapter |');
lines.push('| --- | --- | --- |');
for (const route of contract.routes) lines.push(`| ${route.method} | \`${route.path}\` | ${route.adapter} |`);
lines.push('');
lines.push('## Actions', '');
lines.push('| Action | Auth | Request body | Statuses in the code |');
lines.push('| --- | --- | --- | --- |');
for (const action of contract.actions) {
  const fields = action.requestBody?.fields
    ? action.requestBody.fields.map((field) => `${field.name}${field.required ? '' : '?'}: ${field.type}`).join(', ')
    : action.requestBody
      ? `\`${action.requestBody.type}\` (declared outside db.ts)`
      : 'none read in the adapter';
  const statuses = action.documentedStatuses.length ? action.documentedStatuses.join(', ') : '200, or the error the handler raises';
  lines.push(`| \`${action.action}\` | ${action.auth} | ${escapeCell(fields)} | ${escapeCell(statuses)} |`);
}
lines.push('');
lines.push('## Collections the generic actions accept', '');
lines.push('`query`, `get`, `count` and `write` take a collection name; anything else is a 404. A collection');
lines.push('scoped to `workspace_id` is filtered and written with the caller\'s workspace, never one from the body.', '');
lines.push('| Collection | Table | Scope |');
lines.push('| --- | --- | --- |');
for (const collection of contract.collections) {
  lines.push(`| \`${collection.collection}\` | \`crm.${collection.table}\` | ${collection.scope} |`);
}
lines.push('');

writeFileSync('docs/architecture/api-contract.md', lines.join('\n'));
console.log(
  JSON.stringify(
    { actions: contract.actions.length, routes: contract.routes.length, collections: contract.collections.length, byAuth },
    null,
    2,
  ),
);
