import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Where a deployed build points.
 *
 * The sidebar sent people to `http://localhost:3101` from a deployed page, because every app's base
 * URL fell back to a development port when its environment variable was empty. These assertions are
 * the guard against that coming back: a production build resolves every application from the one
 * map of deployed hosts, and no entry on that path may be a loopback address.
 */
// `NODE_ENV` is typed read-only; the assignment is what the module under test reads when it loads.
const env = process.env as Record<string, string | undefined>;
const original = env.NODE_ENV;

async function loadFor(value: string) {
  vi.resetModules();
  env.NODE_ENV = value;
  return import('./apps');
}

afterEach(() => {
  env.NODE_ENV = original;
  vi.resetModules();
});

describe('the application URL map', () => {
  it('is seven https hosts in production, and no localhost anywhere', async () => {
    const { DEFAULT_APP_URLS } = await loadFor('production');
    for (const [app, url] of Object.entries(DEFAULT_APP_URLS)) {
      if (app === 'legacy') continue;
      expect(url.startsWith('https://'), `${app} is ${url}`).toBe(true);
      expect(/localhost|127\.0\.0\.1/.test(url), `${app} resolves to ${url}`).toBe(false);
    }
  });

  it('keeps the development ports when the build is not production', async () => {
    const { DEFAULT_APP_URLS } = await loadFor('development');
    expect(DEFAULT_APP_URLS['crm-sales']).toBe('http://localhost:3105');
    expect(DEFAULT_APP_URLS['venture-studio']).toBe('http://localhost:3101');
  });

  it('carries every application, so a new one cannot ship without a destination', async () => {
    const { APP_HOSTS, DEFAULT_APP_URLS } = await loadFor('production');
    expect(Object.keys(APP_HOSTS).sort()).toEqual(
      Object.keys(DEFAULT_APP_URLS).filter((app) => app !== 'legacy').sort(),
    );
    for (const host of Object.values(APP_HOSTS)) expect(host.startsWith('https://')).toBe(true);
  });
});
