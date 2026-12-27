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
  return { app, url: origin, commit: health?.commit ?? null, problems };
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
    console.log(`${result.problems.length ? 'FAIL' : 'ok  '} ${result.app} ${result.url} commit=${result.commit ?? 'unknown'}`);
    for (const problem of result.problems) console.log(`     - ${problem}`);
  }
  if (results.some((result) => result.problems.length)) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
