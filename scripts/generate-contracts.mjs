#!/usr/bin/env node
/**
 * Generates packages/contracts/src/db-actions.ts from the server action list.
 *
 * api/_lib/dbActions.ts stays the source of truth (dbActions.test.ts pins it to the
 * switch in db.ts). This script only copies that list into the shared package so
 * applications and the api-client can type against DbAction without importing
 * server code. tests/contracts.test.ts fails when the copy drifts.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const source = await readFile(path.join(root, 'api/_lib/dbActions.ts'), 'utf8');
const start = source.indexOf('export const DB_ACTIONS = [');
const end = source.indexOf('] as const;', start);
if (start < 0 || end < 0) throw new Error('DB_ACTIONS list not found in api/_lib/dbActions.ts.');
const actions = [...source.slice(start, end).matchAll(/"([a-z0-9-]+)"/g)].map((m) => m[1]);
if (actions.length < 100) throw new Error(`Only ${actions.length} actions parsed; refusing to generate a truncated contract.`);

const body = actions.map((a) => `  "${a}",`).join('\n');
const generated = `/**
 * GENERATED FILE - do not edit by hand.
 *
 * Generated from api/_lib/dbActions.ts by scripts/generate-contracts.mjs
 * (pnpm run contracts:generate). tests/contracts.test.ts fails when this list
 * drifts from the server list, and api/_lib/dbActions.test.ts fails when the
 * server list drifts from the switch in api/_lib/db.ts.
 */
export const DB_ACTIONS = [
${body}
] as const;

export type DbAction = (typeof DB_ACTIONS)[number];
`;

const outDir = path.join(root, 'packages/contracts/src');
await mkdir(outDir, { recursive: true });
await writeFile(path.join(outDir, 'db-actions.ts'), generated, 'utf8');
console.log(`contracts: generated ${actions.length} actions into packages/contracts/src/db-actions.ts`);
