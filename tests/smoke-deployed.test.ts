import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { apiHost, appHomes, appHosts, checkApp, checkProduct, checkPublicPrices } from '../scripts/smoke-deployed.mjs';

const ORIGIN = 'https://sales.example';
const API = 'https://api.example';

function site(overrides: { health?: object; healthStatus?: number; html?: string; allowOrigin?: string; apiStatus?: number } = {}) {
  const calls: Array<{ url: string; method: string }> = [];
  const fetchImpl = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = input instanceof Request ? input.url : String(input);
    calls.push({ url, method: init.method ?? 'GET' });
    if (url === `${ORIGIN}/health`) {
      return Response.json(
        overrides.health ?? { status: 'ok', app: 'crm-sales', commit: 'abc', apiBaseUrl: `${API}/api/db` },
        { status: overrides.healthStatus ?? 200 },
      );
    }
    if (new URL(url).origin === ORIGIN) return new Response(overrides.html ?? '<html lang="ar" dir="rtl">');
    if (init.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { 'access-control-allow-origin': overrides.allowOrigin ?? ORIGIN } });
    }
    return new Response('{}', { status: overrides.apiStatus ?? 401 });
  };
  return { fetchImpl, calls };
}
const check = (overrides = {}, commit = '') => {
  const { fetchImpl, calls } = site(overrides);
  return checkApp({ app: 'crm-sales', url: ORIGIN, commit, fetchImpl }).then((result: { problems: string[] }) => ({ ...result, calls }));
};

describe('the deployed smoke check', () => {
  it('knows a host for every application, and every application answers /health', () => {
    const hosts = Object.keys(appHosts());
    expect(hosts).toHaveLength(7);
    for (const app of hosts) expect(existsSync(`apps/${app}/app/health/route.ts`), app).toBe(true);
  });

  it('passes a working application, and never sends a credential', async () => {
    const result = await check();
    expect(result.problems).toEqual([]);
    expect(result.calls.map((call: { method: string }) => call.method)).toEqual(['GET', 'GET', 'OPTIONS', 'POST']);
  });

  it.each([
    ['another application on the host', { health: { app: 'commercial-hub', commit: 'abc' } }, /serves "commercial-hub"/],
    ['a host with no health route', { healthStatus: 404 }, /\/health: HTTP 404/],
    ['a protection page instead of the application', { html: '<html><body>Vercel</body>' }, /did not render the application/],
    ['an API that does not allow this origin', { allowOrigin: 'https://other.example' }, /CORS_ALLOWED_ORIGINS/],
    ['an API that answers without a token', { apiStatus: 200 }, /expected 401/],
  ])('reports %s', async (_name, overrides, message) => {
    const { problems } = await check(overrides);
    expect(problems.join('\n')).toMatch(message);
  });

  it('fails on an old commit only when one is asked for', async () => {
    expect((await check({}, 'abc')).problems).toEqual([]);
    expect((await check({}, 'def')).problems.join()).toMatch(/expected def/);
  });
});

describe('the one address smoke check', () => {
  const homes = appHomes();
  const page = (missing = '') => async (target: string | URL | Request) => {
    const { pathname } = new URL(String(target));
    if (pathname.endsWith('.js')) return new Response('', { status: pathname.includes(missing || 'none') ? 404 : 200 });
    const app = Object.keys(homes).find((name) => homes[name] === pathname);
    return new Response(`<script src="/zones/${app}/_next/static/chunks/main.js"></script>`);
  };

  it('reads seven homes', () => expect(Object.keys(homes)).toHaveLength(7));

  it('passes when every application answers there with its own scripts', async () => {
    expect(await checkProduct({ origin: 'https://one.test', homes, authProjects: { a: 'p', b: 'p' }, fetchImpl: page() })).toEqual([]);
  });

  it('names the application whose scripts are missing, and a second Firebase project', async () => {
    const problems = await checkProduct({ origin: 'https://one.test', homes, authProjects: { a: 'p', b: 'q' }, fetchImpl: page('venture-studio') });
    expect(problems).toHaveLength(2);
    expect(problems.join(' ')).toContain('/venture-studio');
  });
});

describe('the public prices smoke check', () => {
  const answer = (response: Response) => checkPublicPrices({ url: 'https://api.example/prices', fetchImpl: async () => response });

  it('reads the API host from the product map', () => expect(apiHost()).toMatch(/^https:\/\/[^/]+$/));

  it('passes only the four plans the showcase site accepts', async () => {
    expect(await answer(Response.json({ version: 1, plans: [{}, {}, {}, {}] }))).toEqual([]);
    expect(await answer(Response.json({ version: 1, plans: [{}] }))).toHaveLength(1);
  });

  it('names the status and the reason the host gives', async () => {
    const refused = new Response('', { status: 403, headers: { 'x-vercel-mitigated': 'challenge' } });
    expect(await answer(refused)).toEqual(['HTTP 403 (challenge)']);
  });
});
