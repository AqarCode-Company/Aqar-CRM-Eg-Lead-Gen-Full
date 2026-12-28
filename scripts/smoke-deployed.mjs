#!/usr/bin/env node
/**
 * Ask the deployed applications whether they work, from outside, the way a browser reaches them.
 *
 * For each application: `/health` names that application, its sign-in page renders, and the API its
 * browser code calls both accepts that origin and refuses a caller with no token. The last pair is
 * what a green build cannot show: an application can deploy perfectly and still be unable to read
 * one row, because the API's allowed origins live in another project's settings.
 *
 * It signs nobody in and writes nothing.
 *
 *   node scripts/smoke-deployed.mjs                       # every application, on its production host
 *   node scripts/smoke-deployed.mjs --app=crm-sales       # one application
 *   node scripts/smoke-deployed.mjs --commit=<sha>        # also fail when a host serves another commit
 *   node scripts/smoke-deployed.mjs --app=crm-sales --url=http://127.0.0.1:3105
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TIMEOUT_MS = 20_000;
/** The API's own host, read from the map the product's address uses. */
export function apiHost(source = readFileSync(join(ROOT, 'apps/crm-sales/zones.ts'), 'utf8')) {
  const host = /export const API_HOST = '(https:\/\/[^']+)'/.exec(source)?.[1];
  if (!host) throw new Error('No API host found in apps/crm-sales/zones.ts.');
  return host;
}
/** The one application whose sign-in route is not `/login`. */
const SIGN_IN = { 'growth-operations': '/sign-in' };

/** The production hosts, read from the map the navigation uses, so there is one list. */
export function appHosts(source = readFileSync(join(ROOT, 'packages/ui/src/shell/apps.ts'), 'utf8')) {
  const block = /export const APP_HOSTS[^{]*\{([^}]*)\}/.exec(source)?.[1] ?? '';
  const hosts = Object.fromEntries([...block.matchAll(/'([a-z-]+)':\s*'(https:\/\/[^']+)'/g)].map((match) => [match[1], match[2]]));
  if (!Object.keys(hosts).length) throw new Error('No application host found in packages/ui/src/shell/apps.ts.');
  return hosts;
}

/** Every reason this application is not usable. An empty list is a pass. */
export async function checkApp({ app, url, commit = '', fetchImpl = fetch }) {
  const problems = [];
  const origin = new URL(url).origin;
  const request = (target, init = {}) => fetchImpl(target, { redirect: 'follow', ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const attempt = async (what, run) => {
    try {
      return await run();
    } catch (error) {
      problems.push(`${what}: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  };

  const health = await attempt('/health', async () => {
    const response = await request(`${origin}/health`);
    if (response.status !== 200) throw new Error(`HTTP ${response.status}`);
    return response.json();
  });
  if (health && health.app !== app) problems.push(`/health: this host serves "${health.app}", not "${app}"`);
  if (health && commit && health.commit !== commit) {
    problems.push(`/health: serves commit ${health.commit ?? 'unknown'}, expected ${commit}`);
  }

  const signIn = SIGN_IN[app] ?? '/login';
  await attempt(signIn, async () => {
    const response = await request(`${origin}${signIn}`);
    if (response.status !== 200) throw new Error(`HTTP ${response.status}`);
    if (!/<html[^>]*\slang="(ar|en)"/.test(await response.text())) throw new Error('did not render the application');
  });

  if (health?.apiBaseUrl) {
    const api = new URL(`${String(health.apiBaseUrl).replace(/\/$/, '')}/companies-page`, origin);
    await attempt(`API ${api.origin}`, async () => {
      if (api.origin !== origin) {
        const preflight = await request(api, {
          method: 'OPTIONS',
          headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' },
        });
        if (preflight.headers.get('access-control-allow-origin') !== origin) {
          throw new Error(`does not allow ${origin}; add it to CORS_ALLOWED_ORIGINS on the API project`);
        }
      }
      const refused = await request(api, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}' });
      if (refused.status !== 401) throw new Error(`answered HTTP ${refused.status} to a caller with no token, expected 401`);
    });
  }
  return { app, url: origin, commit: health?.commit ?? null, api: health?.apiBaseUrl ?? null, authProject: health?.authProject ?? null, problems };
}

/** The home each application has on the product's address, read from the same file as the hosts. */
export function appHomes(source = readFileSync(join(ROOT, 'packages/ui/src/shell/apps.ts'), 'utf8')) {
  const block = /export const APP_HOME[^{]*\{([^}]*)\}/.exec(source)?.[1] ?? '';
  return Object.fromEntries([...block.matchAll(/'([a-z-]+)':\s*'(\/[^']*)'/g)].map((match) => [match[1], match[2]]));
}

/**
 * Every reason the seven applications are not one product behind one sign-in: a home that the
 * product's address does not pass on to its application, scripts that do not load from there, or two
 * applications that name different Firebase projects.
 */
/** The first hops of a redirect chain, so a loop says which host sends where. Empty when there is none. */
async function redirectTrail(start, fetchImpl, hops = 4) {
  const trail = [];
  let target = start;
  try {
    for (let hop = 0; hop < hops; hop += 1) {
      const response = await fetchImpl(target, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
      const next = response.headers?.get?.('location');
      if (response.status < 300 || response.status >= 400 || !next) break;
      target = new URL(next, target).href;
      trail.push(`${response.status} -> ${target}`);
    }
  } catch {
    // The trail only explains a failure already reported.
  }
  return trail.length ? `; redirects: ${trail.join(', ')}` : '';
}

export async function checkProduct({ origin, homes, authProjects, fetchImpl = fetch }) {
  const problems = [];
  const names = [...new Set(Object.values(authProjects).filter(Boolean))];
  if (names.length > 1) problems.push(`the applications use ${names.length} Firebase projects: ${JSON.stringify(authProjects)}`);
  await Promise.all(
    Object.entries(homes).filter(([app]) => app !== 'crm-sales').map(async ([app, path]) => {
      try {
        const get = (target) => fetchImpl(target, { redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) });
        const response = await get(`${origin}${path}`);
        const script = new RegExp(`/zones/${app}/_next/static/[^"'\\\\ ]+\\.js`).exec(await response.text())?.[0];
        if (response.status !== 200 || !script) throw new Error(`HTTP ${response.status}, and not a page of ${app}`);
        const asset = await get(`${origin}${script}`);
        if (asset.status !== 200) throw new Error(`its script answered HTTP ${asset.status}`);
      } catch (error) {
        // undici says only "fetch failed"; the cause (a redirect loop, a refused connection) is the reason.
        const cause = error instanceof Error && error.cause instanceof Error ? ` (${error.cause.message})` : '';
        problems.push(`${path}: ${error instanceof Error ? error.message : String(error)}${cause}${await redirectTrail(`${origin}${path}`, fetchImpl)}`);
      }
    }),
  );
  return problems;
}

/**
 * Every reason the showcase site cannot show prices. It reads this address on each page view and
 * hides every price when the answer is not the four plans, so no application here shows the failure.
 */
export async function checkPublicPrices({ url, fetchImpl = fetch }) {
  try {
    const response = await fetchImpl(url, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    const reason = response.headers.get('x-vercel-error') ?? response.headers.get('x-vercel-mitigated');
    if (response.status !== 200) return [`HTTP ${response.status}${reason ? ` (${reason})` : ''}`];
    const body = await response.json();
    return body.version === 1 && body.plans?.length === 4 ? [] : ['did not answer the four plans of version 1'];
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)];
  }
}

async function main() {
  const option = (name) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? '';
  const hosts = appHosts();
  const only = option('app');
  const url = option('url');
  if (only && !hosts[only]) throw new Error(`Unknown application "${only}". Known: ${Object.keys(hosts).join(', ')}`);
  if (url && !only) throw new Error('--url needs --app, so the host is checked as one named application.');
  const targets = Object.entries(hosts).filter(([app]) => !only || app === only);
  const results = await Promise.all(targets.map(([app, host]) => checkApp({ app, url: url || host, commit: option('commit') })));
  for (const result of results) {
    console.log(`${result.problems.length ? 'FAIL' : 'ok  '} ${result.app} ${result.url} commit=${result.commit ?? 'unknown'} api=${result.api ?? 'unknown'}`);
    for (const problem of result.problems) console.log(`     - ${problem}`);
  }
  let product = [];
  if (!only) {
    const authProjects = Object.fromEntries(results.map((result) => [result.app, result.authProject]));
    product = await checkProduct({ origin: hosts['crm-sales'], homes: appHomes(), authProjects });
    console.log(`${product.length ? 'FAIL' : 'ok  '} one address ${hosts['crm-sales']}`);
    for (const problem of product) console.log(`     - ${problem}`);
    const pricesUrl = `${apiHost()}/api/db/website-pricing-public`;
    const prices = await checkPublicPrices({ url: pricesUrl });
    console.log(`${prices.length ? 'FAIL' : 'ok  '} public prices ${pricesUrl}`);
    for (const problem of prices) console.log(`     - ${problem}`);
    product.push(...prices);
  }
  if (product.length || results.some((result) => result.problems.length)) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
