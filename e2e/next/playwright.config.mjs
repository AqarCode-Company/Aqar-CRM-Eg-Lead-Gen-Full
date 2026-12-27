/**
 * The Next.js runtime harness.
 *
 * The servers are started by this config, so a local run and a CI run are the same run: the platform
 * API (`tsx server.ts`, port 3000), the same Express adapter the deployed apps talk to, verifying
 * real Firebase ID tokens against the Auth emulator; and one `next dev` per app under test, pointed
 * at that API.
 *
 * The apps run in development mode on purpose. `packages/auth` and `api/_lib/authEmulator.ts` both
 * refuse to point a production build at a local emulator, which is a guard worth keeping: the
 * harness must not be the reason a deployable build learns to trust 127.0.0.1. The production build of
 * every app is a gate in `ci.yml`.
 */
import { defineConfig } from '@playwright/test';
import {
  API_ORIGIN,
  APPS,
  AUTH_EMULATOR_HOST,
  DATABASE_URL,
  FIREBASE_API_KEY,
  FIREBASE_PROJECT_ID,
  REPOSITORY_ROOT,
  appFor,
} from './lib/config.mjs';

/** What every Node server needs to reach the throwaway stack. */
const stackEnv = {
  DATABASE_URL,
  FIREBASE_AUTH_EMULATOR_HOST: AUTH_EMULATOR_HOST,
  FIREBASE_API_KEY,
  FIREBASE_PROJECT_ID,
  // Seals the assistant's provider key in the throwaway database. Thirty-two zero bytes: a value for
  // the harness only, which protects nothing and must never be used anywhere else.
  ASSISTANT_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64'),
  // The commercial hub's owner may edit the published price list, the way production names its editors.
  PRICING_ADMIN_UIDS: appFor('commercial-hub').workspaceId,
};

/** One webServer per app under test, each on its own port and its own Firebase identity. */
const appServers = Object.keys(APPS).map((name) => {
  const app = appFor(name);
  return {
    // Next's own CLI, not `pnpm run dev -- ...`: pnpm forwards the `--` to the script and Next reads
    // it as a project directory. `scripts/verify-next-locale-smoke.mjs` starts the apps the same way.
    command: `node ./node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port ${app.port}`,
    cwd: `${REPOSITORY_ROOT}/${app.directory}`,
    // `/`, not a route: not every app has a /login page, and each app decides where an
    // unauthenticated visitor lands.
    url: `${app.origin}/`,
    env: {
      ...stackEnv,
      // Read at boot by the app's next.config: the app calls /api/db on its own origin, and the
      // harness proxies that to the API so the browser never makes a cross-origin request.
      NEXT_E2E_API_ORIGIN: API_ORIGIN,
      NEXT_E2E_ZONE_ORIGINS: JSON.stringify(Object.fromEntries(Object.keys(APPS).map((zone) => [zone, appFor(zone).origin]))),
      NEXT_PUBLIC_FIREBASE_API_KEY: FIREBASE_API_KEY,
      NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: `${FIREBASE_PROJECT_ID}.firebaseapp.com`,
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: FIREBASE_PROJECT_ID,
      NEXT_PUBLIC_FIREBASE_APP_ID: 'fake-app-id',
      NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST: AUTH_EMULATOR_HOST,
    },
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    stdout: 'ignore',
    stderr: 'pipe',
  };
});

export default defineConfig({
  testDir: './specs',
  // Not `*.spec.mjs`: the root Vitest config claims every `*.spec.*` file in the repository, so
  // `pnpm test` tried to run these through Vitest, where `@playwright/test` has no runner.
  testMatch: '**/*.e2e.mjs',
  outputDir: './test-results',
  globalSetup: './global-setup.mjs',

  // One workspace per app, one database: two specs writing to it at once is a race, not coverage.
  fullyParallel: false,
  workers: 1,
  // A retry hides flakiness behind a green tick, and this harness exists to be believed. Fix the
  // cause instead; the policy is written down in README.md.
  retries: 0,
  forbidOnly: true,
  timeout: 120_000,

  expect: {
    timeout: 20_000,
    toHaveScreenshot: {
      // Stated tolerance, measured rather than guessed: a pixel may differ by up to 0.2 of the
      // colour scale (anti-aliasing on glyph edges), and up to 0.2% of the image may differ at all.
      // Two consecutive runs on the runner differed by 1426 pixels of 1440x900 (0.11%), all of it
      // inside table-body text - sub-pixel positioning, not a visual change. 0.2% sits just above
      // that noise and far below anything a person would call a change: a moved column, a different
      // label or a changed colour runs into the tens of thousands of pixels.
      threshold: 0.2,
      maxDiffPixelRatio: 0.002,
      animations: 'disabled',
      caret: 'hide',
      scale: 'css',
    },
  },

  // Baselines live next to the harness, in one directory, named by hand - no platform or project
  // suffix. They are rendered on Linux in the pinned Chromium below, and that is the only place they
  // are allowed to be produced.
  snapshotPathTemplate: '{testDir}/../baselines/{arg}{ext}',
  // A missing baseline fails the run instead of quietly becoming the new truth.
  updateSnapshots: 'none',

  reporter: [['list'], ['html', { outputFolder: './playwright-report', open: 'never' }]],

  use: {
    browserName: 'chromium',
    // Determinism, value by value: one window size, one pixel ratio, one colour scheme, one locale,
    // one timezone, no animation, no caret, and a browser that will not fill a text field with an
    // autofill suggestion. Each spec sets its own baseURL to the app it covers.
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: 'light',
    locale: 'ar-EG',
    timezoneId: 'Africa/Cairo',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    launchOptions: {
      // The container the harness runs in has no usable Chrome sandbox; the browser only ever opens
      // a throwaway local app.
      chromiumSandbox: false,
      // Text rasterisation pinned: no hinting, no LCD sub-pixel colour, no sub-pixel positioning,
      // and one colour profile. Without these, the same page renders a pixel differently from one
      // runner to the next and a baseline becomes a coin toss.
      args: [
        '--font-render-hinting=none',
        '--disable-lcd-text',
        '--disable-font-subpixel-positioning',
        '--force-color-profile=srgb',
      ],
    },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },

  projects: [{ name: 'chromium' }],

  webServer: [
    {
      command: 'pnpm run dev',
      cwd: REPOSITORY_ROOT,
      url: `${API_ORIGIN}/api/health`,
      env: stackEnv,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    ...appServers,
  ],
});
