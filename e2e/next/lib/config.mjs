/**
 * The fixed inputs of the Next.js browser harness.
 *
 * Everything here is a constant on purpose. A browser journey that invents its own workspace, its
 * own account or its own clock produces screenshots nobody can compare, so the harness names all
 * three once and every spec imports them from here.
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HARNESS_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const REPOSITORY_ROOT = resolve(HARNESS_ROOT, '..', '..');

/** The application under test. `market-research` carries the most complete journeys (see README). */
export const APP_DIRECTORY = 'apps/market-research';
export const APP_PACKAGE = '@aqar/market-research';
export const APP_PORT = 3100;
export const APP_ORIGIN = `http://127.0.0.1:${APP_PORT}`;

/** The platform API, served by the Express adapter the deployed app also talks to. */
export const API_ORIGIN = process.env.NEXT_E2E_API_ORIGIN ?? 'http://127.0.0.1:3000';

export const AUTH_EMULATOR_HOST = process.env.NEXT_E2E_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
export const AUTH_EMULATOR = `http://${AUTH_EMULATOR_HOST}`;
export const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID ?? 'demo-aqarcode';
export const FIREBASE_API_KEY = process.env.FIREBASE_API_KEY ?? 'fake-api-key';

export const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://postgres@127.0.0.1:55432/aqar_dev?sslmode=disable';

/**
 * One workspace for every run. The seed derives every row id from it, so a competitor id is the
 * same string on every run and a baseline that captures a URL keeps matching.
 */
export const WORKSPACE_ID = 'e2e-next-workspace';
export const OWNER = {
  email: 'e2e-next@aqarcode.test',
  password: 'NextE2ePass1234',
  displayName: 'مالك مساحة العمل',
};

/**
 * Every timestamp the seed writes is relative to the moment it ran (`now() - n days`), which would
 * move any date a screen renders and break a baseline tomorrow. The harness pins them to this
 * instant after seeding, so the same rows carry the same dates on every run.
 */
export const FIXED_INSTANT = '2026-01-15T09:00:00.000Z';

/** Seeded rows the specs lean on, copied from `scripts/seed-dev-workspace.mjs`. */
export const SEEDED_COMPETITOR = {
  // The seed writes the English name as the display name, and the directory shows the display name.
  displayName: 'Rival Realty Marketing',
  city: 'القاهرة',
};

/** The row the journey creates. Fixed, because the workspace is reseeded before every spec. */
export const JOURNEY_COMPETITOR = {
  nameAr: 'منافس اختبار الرحلة',
  city: 'طنطا',
};
