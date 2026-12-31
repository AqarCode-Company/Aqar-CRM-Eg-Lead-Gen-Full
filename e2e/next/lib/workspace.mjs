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

/**
 * Read one company row back, the way the CRM journey proves quick add wrote it.
 *
 * The Arabic name is the column the dialog fills and the directory renders, so it is the column that
 * ties the row in the database to the row on screen. `crm.companies` has no English name from quick
 * add - the dialog takes one name and the service files it under the language it is written in.
 */
export function findCompanyByNameAr(app, nameAr) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select id, workspace_id, name_ar, sector_id, country_id, current_stage_code, is_deleted
         from crm.companies
        where workspace_id = $1 and name_ar = $2 and is_deleted = false`,
      [app.workspaceId, nameAr],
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

/** Read one delivery project back, for the same reason. */
export function findDeliveryProject(app, name) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select id, workspace_id, name, client_name, status, health, sla_target_days, created_at
         from crm.delivery_projects
        where workspace_id = $1 and name = $2`,
      [app.workspaceId, name],
    );
    return rows[0] ?? null;
  });
}

/** Add a project older than the first page to the disposable Solution Studio workspace. */
export function seedHandoffProjects(app) {
  return withClient(async (client) => {
    await client.query(
      `insert into crm.delivery_projects (workspace_id, name, created_by_uid, updated_at)
       select $1, 'Handoff fixture ' || n, $1, $2::timestamptz + n * interval '1 second'
         from generate_series(1, 101) n`,
      [app.workspaceId, FIXED_INSTANT],
    );
    const { rows } = await client.query(
      `insert into crm.delivery_projects (workspace_id, name, created_by_uid, updated_at)
       values ($1, 'Handoff older target', $1, $2::timestamptz - interval '1 day') returning id`,
      [app.workspaceId, FIXED_INSTANT],
    );
    return rows[0].id;
  });
}

export function findSolutionHandoff(app, briefId) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select handoff_project_id from crm.solution_blueprints where workspace_id = $1 and brief_id = $2`,
      [app.workspaceId, briefId],
    );
    return rows[0]?.handoff_project_id ?? null;
  });
}

/** Read one checklist criterion back, by the project it belongs to. */
export function findChecklistItem(app, projectId, label) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select id, workspace_id, project_id, label, state, position
         from crm.delivery_checklist_items
        where workspace_id = $1 and project_id = $2 and label = $3`,
      [app.workspaceId, projectId, label],
    );
    return rows[0] ?? null;
  });
}

/**
 * Write one attachment row for a delivery project, with no bytes behind it.
 *
 * The job now runs an object store, so the upload path itself is exercised by
 * `delivery-success.journey.e2e.mjs` step 10b, through the screen. This helper stays for the one
 * thing a seeded row proves on its own - the parent link, the list and the screen - without
 * depending on a bucket that may not exist on a developer's machine.
 */
export function seedProjectDocument(app, projectId, fileName, mimeType, bytes) {
  return withClient(async (client) => {
    const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    await client.query(
      `insert into crm.attachments
         (id, workspace_id, delivery_project_id, file_name, mime_type, size_bytes, created_by_uid)
       values ($1, $2, $3, $4, $5, $6, $2)`,
      [id, app.workspaceId, projectId, fileName, mimeType, bytes],
    );
    return id;
  });
}

/** Read one attachment back, by the delivery project it hangs off. */
export function findProjectDocument(app, projectId, fileName) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select id, workspace_id, delivery_project_id, file_name, mime_type, size_bytes, storage_key
         from crm.attachments
        where workspace_id = $1 and delivery_project_id = $2 and file_name = $3`,
      [app.workspaceId, projectId, fileName],
    );
    return rows[0] ?? null;
  });
}

/** Read one milestone back, by the project it belongs to. */
export function findDeliveryMilestone(app, projectId, name) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select id, workspace_id, project_id, name, position, status
         from crm.delivery_milestones
        where workspace_id = $1 and project_id = $2 and name = $3`,
      [app.workspaceId, projectId, name],
    );
    return rows[0] ?? null;
  });
}

/** Read one deliverable back, by the project it belongs to. */
export function findDeliveryDeliverable(app, projectId, name) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select id, workspace_id, project_id, milestone_id, name, kind, status
         from crm.delivery_deliverables
        where workspace_id = $1 and project_id = $2 and name = $3`,
      [app.workspaceId, projectId, name],
    );
    return rows[0] ?? null;
  });
}

/**
 * The primary contact a quick-add wrote, read back the same way as the company.
 *
 * The dialog does not show the contact after saving, so a batch that wrote the company and dropped
 * the contact would look identical on screen. This is the row that proves it did not.
 */
export function findContactForCompany(app, companyId) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select id, workspace_id, company_id, full_name, is_primary, is_deleted
         from crm.contacts
        where workspace_id = $1 and company_id = $2 and is_deleted = false`,
      [app.workspaceId, companyId],
    );
    return rows[0] ?? null;
  });
}

/** The audit row the same batch wrote for the company, by the id it names. */
export function findAuditLogForEntity(app, entityId) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select id, workspace_id, action, entity, entity_id, actor_label
         from crm.audit_logs
        where workspace_id = $1 and entity_id = $2
        order by created_at desc
        limit 1`,
      [app.workspaceId, entityId],
    );
    return rows[0] ?? null;
  });
}

/**
 * How many open opportunities a company has.
 *
 * Quick add is supposed to land the company and its first opportunity in one write, so a company
 * with zero opportunities is the half-created record the batch exists to prevent.
 */
export function countOpenOpportunitiesForCompany(app, companyId) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select count(*)::int as count
         from crm.opportunities
        where workspace_id = $1 and company_id = $2 and is_deleted = false`,
      [app.workspaceId, companyId],
    );
    return rows[0]?.count ?? 0;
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

/**
 * The numbers the read-only market-research surfaces render, read from the same tables the API
 * reads.
 *
 * Settings counts the directory, insights counts competitors nobody has verified, and intelligence
 * counts open needs, recorded pains and open findings. Each spec compares one of these against the
 * text on screen, so a route that renders a placeholder, a stale cache or a hard-coded zero fails
 * here even though every unit test with a mocked service still passes.
 */
export function readMarketResearchFacts(app) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select
         (select count(*) from crm.competitors
           where workspace_id = $1 and is_deleted = false)::int as competitors,
         (select count(*) from crm.competitors
           where workspace_id = $1 and is_deleted = false and last_verified_at is null)::int as unverified,
         (select count(*) from crm.market_needs
           where workspace_id = $1 and status = 'open')::int as open_needs,
         (select count(*) from crm.market_pains where workspace_id = $1)::int as pains,
         (select count(*) from crm.competitor_findings
           where workspace_id = $1 and status in ('new','reviewing'))::int as open_findings`,
      [app.workspaceId],
    );
    const names = await client.query(
      `select display_name from crm.competitors
        where workspace_id = $1 and is_deleted = false
        order by display_name`,
      [app.workspaceId],
    );
    return { ...rows[0], names: names.rows.map((row) => row.display_name) };
  });
}

/**
 * One open need and one recorded pain.
 *
 * The seed writes competitors and ideas, but no market needs or pains, so without these two rows the
 * intelligence assertion would tie zero to zero and prove nothing. They are written with the
 * schema's own columns (`db/migrations/0001_competitor_intelligence.sql`), fixed ids so a rerun does
 * not add a second copy, and the spec still reads the counts back out of the database.
 */
export function seedMarketIntelligence(app) {
  return withClient(async (client) => {
    await client.query(
      `insert into crm.market_needs (id, workspace_id, need, gap, severity, status)
       values ($1, $2, 'احتياج اختبار الرحلة', 'لا يوجد منافس يغطيه', 'high', 'open')
       on conflict (id) do nothing`,
      [`${app.workspaceId}:need:journey`, app.workspaceId],
    );
    await client.query(
      `insert into crm.market_pains (id, workspace_id, pain, occurrences)
       values ($1, $2, 'ألم اختبار الرحلة', 1)
       on conflict (id) do nothing`,
      [`${app.workspaceId}:pain:journey`, app.workspaceId],
    );
  });
}


/** One source in the evidence library, for a journey that cites it. */
export function seedEvidenceSource(app, { id, title, url }) {
  return withClient((client) =>
    client.query(
      `insert into crm.evidence_sources (id, workspace_id, url, title, source_type)
       values ($1, $2, $3, $4, 'other')`,
      [id, app.workspaceId, url, title],
    ),
  );
}

/** One price whose page moved since a person last looked, marked the way the daily read marks it. */
export function seedChangedPricePage(app, { id, url, before, now }) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `insert into crm.competitor_pricing_observations
         (id, workspace_id, competitor_id, package_name, amount_min, currency, source_url,
          page_figures, page_figures_now, page_checked_at, page_changed_at)
       select $1, $2, c.id, 'Gold', 12000, 'EGP', $3, $4, $5, now(), now()
         from crm.competitors c where c.workspace_id = $2 order by c.id limit 1
       returning competitor_id`,
      [id, app.workspaceId, url, before, now],
    );
    return rows[0].competitor_id;
  });
}

/** A study of the workspace's first market, with one page the web search found for it. */
export function seedWebResult(app, { projectId, resultId, url, title }) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `insert into crm.research_projects (id, workspace_id, title, status, sector_id, created_by_uid)
       select $1, $2, 'دراسة بحث النت', 'active', s.id, $2
         from crm.sectors s where s.workspace_id = $2 order by s.id limit 1
       returning sector_id`,
      [projectId, app.workspaceId],
    );
    await client.query(
      `insert into crm.assistant_proposals (id, workspace_id, tool, summary, payload)
       values ($1, $2, 'add_evidence_source', $3, $4)`,
      [
        resultId,
        app.workspaceId,
        title,
        JSON.stringify({ kind: 'prices', url, title, extract: 'تبدأ الباقات من 12,000 جنيه', publisher: 'rival.example', publishedAt: null, market: rows[0].sector_id, place: '' }),
      ],
    );
  });
}

export function findEvidenceSource(app, url) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      'select title, source_type, fetched_at from crm.evidence_sources where workspace_id = $1 and url = $2',
      [app.workspaceId, url],
    );
    return rows[0] ?? null;
  });
}

export function findPriceObservation(app, id) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select amount_min, page_figures, page_changed_at
         from crm.competitor_pricing_observations where workspace_id = $1 and id = $2`,
      [app.workspaceId, id],
    );
    return rows[0] ?? null;
  });
}

/** One message the sending agent reported as failed. It is a row to read; nothing sends it. */
export function seedFailedMessage(app, { id, address, error }) {
  return withClient((client) =>
    client.query(
      `insert into crm.comms_outbox (id, workspace_id, channel, address, subject, status, attempts, last_error)
       values ($1, $2, 'email', $3, 'عرض', 'failed', 1, $4)`,
      [id, app.workspaceId, address, error],
    ),
  );
}

/** An inbound calendar whose last pull failed and is due again later, so no scheduler run touches it. */
export function seedFailedCalendar(app, { id, name, error }) {
  return withClient((client) =>
    client.query(
      `insert into crm.channel_feeds (id, workspace_id, channel, listing_name, direction, ics_url, last_status, last_error, failure_count, last_attempt_at, next_attempt_at)
       values ($1, $2, 'other', $3, 'in', 'https://calendar.invalid/feed.ics', 'failed', $4, 1, now(), now() + interval '1 hour')`,
      [id, app.workspaceId, name, error],
    ),
  );
}
