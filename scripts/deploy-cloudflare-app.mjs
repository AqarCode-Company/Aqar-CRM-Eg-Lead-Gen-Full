#!/usr/bin/env node
/**
 * Builds one application for Cloudflare Workers and publishes it.
 *
 * Cloudflare holds a second copy of the applications, always on the newest main, so there is one to
 * use when Vercel refuses a deployment or is down. The copies share one address, the crm-sales Worker,
 * and use the API Worker. An application without a copy yet is linked to on the product's address.
 *
 *   node scripts/deploy-cloudflare-app.mjs crm-sales --dry-run   # build, publish nothing
 *   node scripts/deploy-cloudflare-app.mjs crm-sales             # build and publish
 *
 * Needs `pnpm install` in `cloudflare/`, CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID to publish, and the NEXT_PUBLIC_FIREBASE_*
 * values to build an application somebody can sign in to.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { appHosts } from './smoke-deployed.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** The account's workers.dev subdomain. It is part of every public address, not a credential. */
const SUBDOMAIN = 'm-ssaid356.workers.dev';
/** The Worker of the root `wrangler.jsonc`, which runs `api/`. */
const API_WORKER = 'aqar-crm';
/**
 * The applications published here. The workflow's matrix is held to this list. When one is added,
 * publish it before crm-sales: a Worker cannot be bound to one that does not exist.
 */
export const COPIES = ['crm-sales'];
const FIREBASE = ['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'APP_ID'].map((name) => `NEXT_PUBLIC_FIREBASE_${name}`);

export const workerName = (app) => `aqar-${app}`;
export const workerUrl = (app) => `https://${workerName(app)}.${SUBDOMAIN}`;

/** What the browser code of a copy is built with. */
export function buildEnv(copies = COPIES) {
  return {
    // The application's own origin: `cloudflare/entry.mjs` hands these calls to the API Worker.
    NEXT_PUBLIC_API_BASE_URL: '/api/db',
    ...Object.fromEntries(copies.map((app) => [`NEXT_PUBLIC_APP_URL_${app.toUpperCase().replaceAll('-', '_')}`, workerUrl('crm-sales')])),
  };
}

/** The Worker's configuration. Its paths are relative to the file, which sits in the app's `.open-next/`. */
export function workerConfig(app, compatibilityDate, commit, copies = COPIES) {
  const zones = app === 'crm-sales' ? copies.filter((copy) => copy !== app) : [];
  return {
    name: workerName(app),
    main: 'entry.mjs',
    compatibility_date: compatibilityDate,
    compatibility_flags: ['nodejs_compat'],
    assets: { directory: 'assets', binding: 'ASSETS' },
    services: [{ binding: 'API', service: API_WORKER }, ...zones.map((zone) => ({ binding: `ZONE_${zone}`, service: workerName(zone) }))],
    // The name `/health` reads on Vercel, so one check proves which commit either host serves.
    vars: { VERCEL_GIT_COMMIT_SHA: commit },
    observability: { enabled: true },
  };
}

function main() {
  const [app, ...flags] = process.argv.slice(2);
  const apps = Object.keys(appHosts());
  if (!apps.includes(app)) throw new Error(`Name one application: ${apps.join(', ')}.`);
  const dryRun = flags.includes('--dry-run');
  const missing = FIREBASE.filter((name) => !process.env[name]);
  if (missing.length > 0) throw new Error(`Nobody could sign in to this build. Missing: ${missing.join(', ')}.`);

  const cwd = path.join(ROOT, 'apps', app);
  const env = { ...process.env, ...buildEnv() };
  // The adapter and Wrangler are locked in `cloudflare/`, outside the workspace.
  const run = (tool, ...args) => execFileSync(path.join(ROOT, 'cloudflare/node_modules/.bin', tool), args, { cwd, env, stdio: 'inherit' });
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  // One date for the API and its applications.
  const date = /"compatibility_date":\s*"([^"]+)"/.exec(readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8'))[1];

  const shared = path.join(ROOT, 'cloudflare/open-next.config.ts');
  run('opennextjs-cloudflare', 'build', '--openNextConfigPath', path.relative(cwd, shared), '--skipWranglerConfigCheck');
  const built = path.join(cwd, '.open-next');
  copyFileSync(path.join(ROOT, 'cloudflare/entry.mjs'), path.join(built, 'entry.mjs'));
  const config = path.join(built, 'wrangler.json');
  writeFileSync(config, JSON.stringify(workerConfig(app, date, commit), null, 2));
  run('wrangler', 'deploy', '--config', config, ...(dryRun ? ['--dry-run'] : []));
  console.log(dryRun ? `Built ${workerName(app)}. Nothing was published.` : `Published ${workerUrl(app)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
