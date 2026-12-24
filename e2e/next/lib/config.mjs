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

/**
 * The applications under test, each with its own workspace.
 *
 * One workspace per app, not one shared between them: a spec that seeds, writes and screenshots must
 * not be able to change what another app's spec sees, and the seed script scopes every row it writes
 * to the workspace it is given.
 */
export const APPS = {
  'market-research': {
    directory: 'apps/market-research',
    packageName: '@aqar/market-research',
    port: 3100,
    workspaceId: 'e2e-next-market-research',
    email: 'e2e-market-research@aqarcode.test',
  },
  'venture-studio': {
    directory: 'apps/venture-studio',
    packageName: '@aqar/venture-studio',
    port: 3200,
    workspaceId: 'e2e-next-venture-studio',
    email: 'e2e-venture-studio@aqarcode.test',
  },
  'crm-sales': {
    directory: 'apps/crm-sales',
    packageName: '@aqar/crm-sales',
    port: 3105,
    workspaceId: 'e2e-next-crm-sales',
    email: 'e2e-crm-sales@aqarcode.test',
  },
  'commercial-hub': {
    directory: 'apps/commercial-hub',
    packageName: '@aqar/commercial-hub',
    port: 3104,
    workspaceId: 'e2e-next-commercial-hub',
    email: 'e2e-commercial-hub@aqarcode.test',
  },
  'growth-operations': {
    directory: 'apps/growth-operations',
    packageName: '@aqar/growth-operations',
    port: 3107,
    workspaceId: 'e2e-next-growth-operations',
    email: 'e2e-growth-operations@aqarcode.test',
  },
  'solution-studio': {
    directory: 'apps/solution-studio',
    packageName: '@aqar/solution-studio',
    port: 3103,
    workspaceId: 'e2e-next-solution-studio',
    email: 'e2e-solution-studio@aqarcode.test',
  },
  'delivery-success': {
    directory: 'apps/delivery-success',
    packageName: '@aqar/delivery-success',
    port: 3106,
    workspaceId: 'e2e-next-delivery-success',
    email: 'e2e-delivery-success@aqarcode.test',
  },
};

/**
 * The origin the repository declares for the app under test, when it declares one.
 *
 * The consolidation sets `E2E_APP_ORIGIN` once, so the harness, the accessibility audit and the
 * visual baselines all name one host instead of each hardcoding a port. It is read here and nowhere
 * else. While the harness covers more than one app a single declared origin would be ambiguous, so
 * it is ignored until the consolidation leaves one - which is why this is inert today.
 */
const DECLARED_APP_ORIGIN = (process.env.E2E_APP_ORIGIN ?? '').trim().replace(/\/+$/, '');
const DECLARED_ORIGIN_APPLIES = DECLARED_APP_ORIGIN !== '' && Object.keys(APPS).length === 1;

/** Resolve one app's settings, and fail loudly on a name the harness does not cover. */
export function appFor(name) {
  const app = APPS[name];
  if (!app) {
    throw new Error(`Unknown app "${name}". The harness covers: ${Object.keys(APPS).join(', ')}.`);
  }
  if (DECLARED_ORIGIN_APPLIES) {
    return { ...app, name, origin: DECLARED_APP_ORIGIN, port: Number(new URL(DECLARED_APP_ORIGIN).port) };
  }
  return { ...app, name, origin: `http://127.0.0.1:${app.port}` };
}

/** The platform API, served by the Express adapter the deployed apps also talk to. */
export const API_ORIGIN = process.env.NEXT_E2E_API_ORIGIN ?? 'http://127.0.0.1:3000';

export const AUTH_EMULATOR_HOST = process.env.NEXT_E2E_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
export const AUTH_EMULATOR = `http://${AUTH_EMULATOR_HOST}`;
export const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID ?? 'demo-aqarcode';
export const FIREBASE_API_KEY = process.env.FIREBASE_API_KEY ?? 'fake-api-key';

export const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://postgres@127.0.0.1:55432/aqar_dev?sslmode=disable';

/** The owner account every app's workspace is seeded for. The uid is the workspace id. */
export const OWNER = {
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

export const SEEDED_IDEA = {
  title: 'متابعة أسعار المنافسين أسبوعيًا',
  status: 'مُتحقَّق منها',
};

/** A company the CRM seed writes, so the directory assertion names a row the seed owns. */
export const SEEDED_COMPANY = {
  nameAr: 'فندق كليوباترا ريزيدنس',
};

/** The company the CRM journey creates through the header's quick add. */
export const JOURNEY_COMPANY = {
  nameAr: 'شركة اختبار الإضافة السريعة',
  // The batch writes the primary contact as well, and the journey reads that row back: it is one of
  // the two documents the operator cannot see fail.
  contactName: 'مسؤول اختبار الرحلة',
};

export const JOURNEY_COMPETITOR = {
  nameAr: 'منافس اختبار الرحلة',
  city: 'طنطا',
};

export const JOURNEY_IDEA = {
  title: 'فكرة اختبار الرحلة',
  summary: 'فرضية أنشأها اختبار المتصفح للتأكد من أن الكتابة تصل إلى قاعدة البيانات.',
};
