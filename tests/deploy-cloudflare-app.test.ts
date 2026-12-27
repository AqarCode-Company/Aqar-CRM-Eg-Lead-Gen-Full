import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ZONES, zoneOf } from '../apps/crm-sales/zones';
import { COPIES, buildEnv, workerConfig, workerName, workerUrl } from '../scripts/deploy-cloudflare-app.mjs';

/** The Cloudflare copies must stand without Vercel, or they are of no use on the day they are needed. */
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const APPS = readdirSync(path.join(ROOT, 'apps'));
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');

describe('the Cloudflare copy of an application', () => {
  it('sends people to the one address of the copies and never to Vercel', () => {
    const env: Record<string, string> = buildEnv(APPS);
    const shell = read('packages/ui/src/shell/apps.ts');
    for (const app of APPS) {
      const name = `NEXT_PUBLIC_APP_URL_${app.toUpperCase().replaceAll('-', '_')}`;
      expect(shell).toContain(`process.env.${name}`);
      expect(env[name]).toBe(workerUrl('crm-sales'));
    }
    expect(JSON.stringify(env)).not.toContain('vercel');
  });

  it('is bound to the Worker that runs the API', () => {
    const api = /"name":\s*"([^"]+)"/.exec(read('wrangler.jsonc'))?.[1];
    expect(workerConfig('crm-sales', '2026-01-01', 'abc', ['crm-sales']).services).toEqual([{ binding: 'API', service: api }]);
    expect(APPS.map(workerName)).not.toContain(api);
  });

  it('binds the crm-sales copy, and only that one, to the other copies', () => {
    const bindings = (app: string) => workerConfig(app, '2026-01-01', 'abc', APPS).services.map(({ binding }) => binding);
    expect(bindings('crm-sales').sort()).toEqual(['API', ...Object.keys(ZONES).map((zone) => `ZONE_${zone}`)].sort());
    expect(bindings('market-research')).toEqual(['API']);
  });

  it('is published by the workflow for every application on the list', () => {
    const matrix = /app: \[([^\]]*)\]/.exec(read('.github/workflows/deploy-mirror-cloudflare.yml'))?.[1].split(',').map((app) => app.trim());
    expect(matrix).toEqual(COPIES);
  });
});

describe('the owner of a path', () => {
  it('is read from the first segment, or from the name after /zones', () => {
    expect(zoneOf('/competitors/12')).toBe('market-research');
    expect(zoneOf('/zones/venture-studio/_next/static/a.js')).toBe('venture-studio');
    for (const path of ['/', '/companies', '/health', '/_next/static/a.js', '/zones/unknown/a.js', '/constructor', '/zones/constructor/a.js']) expect(zoneOf(path)).toBeNull();
  });
});
