/**
 * The workspace every run starts from.
 *
 * Three steps, in order, and each one exists for a reason the harness cannot skip:
 *
 *   1. one verified account in the Auth emulator per app, with a fixed uid, so the token the browser
 *      gets names the same workspace on every run;
 *   2. the repository's own seed script (`scripts/seed-dev-workspace.mjs`) against that uid, so the
 *      screens have real rows from the real schema and no fixture invents a second source of truth;
 *   3. a pin on every timestamp the seed wrote, because the seed writes them relative to `now()` and
 *      a date that moves is a baseline that fails tomorrow.
 *
 * Every function takes the app it works on (`appFor('venture-studio')`), so a second app reuses this
 * file instead of growing a copy of it.
 */
import { spawnSync } from 'node:child_process';
import pg from 'pg';
import { pgConnectionOptions } from '../../../api/_lib/pgConnectionOptions.js';
import {
  AUTH_EMULATOR,
  DATABASE_URL,
  FIREBASE_API_KEY,
  FIREBASE_PROJECT_ID,
  FIXED_INSTANT,
  OWNER,
  REPOSITORY_ROOT,
} from './config.mjs';

const EMULATOR_SIGNUP = `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/accounts`;
const EMULATOR_SIGNIN = `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_API_KEY}`;

async function emulatorJson(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  return { ok: response.ok, status: response.status, body: parsed, text };
}

/** Wait for the emulator the workflow started in the background. */
export async function waitForEmulator(timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${AUTH_EMULATOR}/`);
      if (response.ok) return;
    } catch {
      // still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`The Auth emulator did not answer at ${AUTH_EMULATOR} within ${timeoutMs}ms.`);
}

/**
 * One verified account whose uid is the app's workspace id.
 *
 * The emulator mints a random uid for `accounts:signUp`, which would make every row id - and every
 * screenshot - different per run. Its Admin endpoint accepts the `localId` we choose, so the
 * workspace is named, not discovered.
 */
export async function ensureOwnerAccount(app) {
  const created = await emulatorJson(EMULATOR_SIGNUP, {
    localId: app.workspaceId,
    email: app.email,
    password: OWNER.password,
    emailVerified: true,
    displayName: OWNER.displayName,
  });
  if (created.ok) return;

  // A previous run in the same emulator already created it. Sign in to prove the uid is still the
  // one the seed uses; a different uid would silently point the browser at an empty workspace.
  const signedIn = await emulatorJson(EMULATOR_SIGNIN, {
    email: app.email,
    password: OWNER.password,
    returnSecureToken: true,
  });
  if (!signedIn.ok) {
    throw new Error(
      `Could not create or sign in the harness account ${app.email}: ${created.text} / ${signedIn.text}`,
    );
  }
  if (signedIn.body?.localId !== app.workspaceId) {
    throw new Error(
      `The emulator holds ${app.email} under uid ${signedIn.body?.localId}, not ${app.workspaceId}. ` +
        'Delete that account (or restart the emulator) so the harness can create the workspace it seeds.',
    );
  }
}

function runSeed(app) {
  const result = spawnSync(
    process.execPath,
    ['scripts/seed-dev-workspace.mjs', '--workspace', app.workspaceId, '--email', app.email, '--force'],
    {
      cwd: REPOSITORY_ROOT,
      env: { ...process.env, DATABASE_URL },
      encoding: 'utf8',
    },
  );
  if (result.status !== 0) {
    throw new Error(`The seed script failed:\n${result.stdout}\n${result.stderr}`);
  }
  return result.stdout
    .trim()
    .split('\n')
    .filter((line) => line.startsWith('Seeded'))
    .join(' ');
}

/** The tables the seeded screens read, and the timestamps on them the seed leaves relative. */
const PINNED_TIMESTAMPS = [
  ['crm.competitors', ['created_at', 'updated_at']],
  ['crm.companies', ['created_at', 'updated_at', 'last_contact_at', 'next_action_due_at']],
  ['crm.contacts', ['created_at', 'updated_at']],
  ['crm.opportunities', ['created_at', 'updated_at', 'next_action_due_at']],
  ['crm.activities', ['created_at', 'updated_at', 'occurred_at']],
];

async function pinTimestamps(client, app) {
  for (const [table, columns] of PINNED_TIMESTAMPS) {
    const assignments = columns.map((column) => `${column} = $1`).join(', ');
    await client.query(`update ${table} set ${assignments} where workspace_id = $2`, [
      FIXED_INSTANT,
      app.workspaceId,
    ]);
  }

  // Ideas are listed newest-updated first, so pinning them all to one instant would leave the order
  // up to the database. One hour apart, in id order, keeps both the dates and the order fixed.
  const ideasTable = await client.query("select to_regclass('crm.ideas') as ideas");
  if (ideasTable.rows[0]?.ideas) {
    await client.query(
      `with ranked as (
         select id, row_number() over (order by id) as position
           from crm.ideas where workspace_id = $2
       )
       update crm.ideas i
          set created_at = $1::timestamptz - (r.position * interval '1 hour'),
              updated_at = $1::timestamptz - (r.position * interval '1 hour')
         from ranked r
        where i.id = r.id`,
      [FIXED_INSTANT, app.workspaceId],
    );
  }

  // The workspace and its user are keyed by their own id, not by a workspace_id column.
  await client.query('update crm.workspaces set created_at = $1, updated_at = $1 where id = $2', [
    FIXED_INSTANT,
    app.workspaceId,
  ]);
  await client.query('update crm.users set last_seen_at = $1 where id = $2', [
    FIXED_INSTANT,
    app.workspaceId,
  ]);
}

async function withClient(work) {
  const client = new pg.Client(pgConnectionOptions(DATABASE_URL));
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/**
 * Seed one app's fixed workspace and pin its clock. Idempotent: the seed deletes the workspace's rows
 * first, so running it twice leaves the same data rather than a second copy.
 */
export async function seedWorkspace(app) {
  const summary = runSeed(app);
  return withClient(async (client) => {
    await pinTimestamps(client, app);
    const { rows } = await client.query(
      `select
         (select count(*) from crm.companies where workspace_id = $1 and is_deleted = false) companies,
         (select count(*) from crm.competitors where workspace_id = $1) competitors,
         (select count(*) from crm.ideas where workspace_id = $1) ideas`,
      [app.workspaceId],
    );
    return { summary, counts: rows[0] };
  });
}

/** Read one competitor row back, the way the journey proves the write landed where the API writes. */
export function findCompetitorByDisplayName(app, displayName) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select id, workspace_id, display_name, city, status, created_at
         from crm.competitors
        where workspace_id = $1 and display_name = $2 and is_deleted = false`,
      [app.workspaceId, displayName],
    );
    return rows[0] ?? null;
  });
}

/** Read one solution brief back, for the same reason. */
export function findSolutionBriefByTitle(app, title) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select id, workspace_id, title, problem, status, feasibility_verdict, created_at
         from crm.solution_briefs
        where workspace_id = $1 and title = $2`,
      [app.workspaceId, title],
    );
    return rows[0] ?? null;
  });
}

/** Read one requirement back, by the brief it belongs to. */
export function findSolutionRequirement(app, briefId, statement) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select id, workspace_id, brief_id, kind, statement, priority
         from crm.solution_requirements
        where workspace_id = $1 and brief_id = $2 and statement = $3`,
      [app.workspaceId, briefId, statement],
    );
    return rows[0] ?? null;
  });
}

/** Read one risk back, by the brief it belongs to. */
export function findSolutionRisk(app, briefId, description) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select id, workspace_id, brief_id, description, severity, mitigation
         from crm.solution_risks
        where workspace_id = $1 and brief_id = $2 and description = $3`,
      [app.workspaceId, briefId, description],
    );
    return rows[0] ?? null;
  });
}

/** Read one idea row back, for the same reason. */
export function findIdeaByTitle(app, title) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select id, workspace_id, title, summary, status, priority, updated_at
         from crm.ideas
        where workspace_id = $1 and title = $2`,
      [app.workspaceId, title],
    );
    return rows[0] ?? null;
  });
}

/** Set a distinct workspace profile so a fallback cannot satisfy the settings journey. */
export function setJourneyWorkspaceProfile(app) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `update crm.workspaces set owner_name = $2, timezone = $3 where id = $1
       returning owner_name as "ownerName", timezone`,
      [app.workspaceId, 'مالك اختبار الإعدادات', 'Asia/Riyadh'],
    );
    if (!rows[0]) throw new Error('The seeded workspace was not found.');
    return rows[0];
  });
}
