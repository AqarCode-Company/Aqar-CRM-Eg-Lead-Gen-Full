import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool, type PoolClient } from 'pg';
import { closeDbPool, executeWriteOps, runCompetitorCoverage, type AuthUser } from '../../api/_lib/db.js';
import { approveCampaign, getCampaign, saveCampaign } from '../../api/_lib/campaigns.js';
import { consumeOAuthState, registerOAuthState, signOAuthState } from '../../api/_lib/socialAccounts.js';
import { listCalendars, getCalendar, calendarProgress } from '../../api/_lib/social.js';
import { channelFeedSync } from '../../api/_lib/channelFeeds.js';
import { setAssignmentSql } from '../../api/_lib/writeSql.js';

const databaseUrl = process.env.TENANT_BOUNDARY_TEST_DATABASE_URL;
const enabled = Boolean(databaseUrl);
if (databaseUrl) process.env.DATABASE_URL = databaseUrl;
let pool: Pool | undefined;

async function withLegacyCampaignTargetRows(run: () => Promise<unknown>): Promise<void> {
  if (!pool) throw new Error('PostgreSQL test pool was not initialized.');
  // Simulate rows written before migration 0025. Re-adding NOT VALID constraints
  // preserves those historical rows while enforcing every subsequent write.
  await pool.query(
    'alter table crm.campaign_steps drop constraint campaign_steps_workspace_campaign_fk; ' +
    'alter table crm.campaign_targets drop constraint campaign_targets_workspace_company_fk; ' +
    'alter table crm.campaign_targets drop constraint campaign_targets_workspace_contact_fk',
  );
  try {
    await run();
  } finally {
    await pool.query(
      'alter table crm.campaign_steps add constraint campaign_steps_workspace_campaign_fk ' +
      'foreign key (workspace_id, campaign_id) references crm.campaigns (workspace_id, id) on delete cascade not valid; ' +
      'alter table crm.campaign_targets add constraint campaign_targets_workspace_company_fk ' +
      'foreign key (workspace_id, company_id) references crm.companies (workspace_id, id) on delete cascade not valid; ' +
      'alter table crm.campaign_targets add constraint campaign_targets_workspace_contact_fk ' +
      'foreign key (workspace_id, contact_id) references crm.contacts (workspace_id, id) ' +
      'on delete set null (contact_id) not valid',
    );
  }
}

const workspaceA: AuthUser = { uid: 'tenant-a', email: 'a@example.test', emailVerified: true };
const workspaceB: AuthUser = { uid: 'tenant-b', email: 'b@example.test', emailVerified: true };


async function withLegacySocialCalendarRows(run: () => Promise<unknown>): Promise<void> {
  if (!pool) throw new Error('PostgreSQL test pool was not initialized.');
  await pool.query('alter table crm.social_calendars drop constraint social_calendars_workspace_account_fk');
  try {
    await run();
  } finally {
    await pool.query(
      'alter table crm.social_calendars add constraint social_calendars_workspace_account_fk ' +
      'foreign key (workspace_id, account_id) references crm.social_accounts (workspace_id, id) on delete cascade not valid',
    );
  }
}

async function withLegacySocialPostRows(run: () => Promise<unknown>): Promise<void> {
  if (!pool) throw new Error('PostgreSQL test pool was not initialized.');
  await pool.query(
    'alter table crm.social_posts drop constraint social_posts_workspace_calendar_fk; ' +
    'alter table crm.social_posts drop constraint social_posts_workspace_account_fk',
  );
  try {
    await run();
  } finally {
    await pool.query(
      'alter table crm.social_posts add constraint social_posts_workspace_calendar_fk ' +
      'foreign key (workspace_id, calendar_id) references crm.social_calendars (workspace_id, id) on delete cascade not valid; ' +
      'alter table crm.social_posts add constraint social_posts_workspace_account_fk ' +
      'foreign key (workspace_id, account_id) references crm.social_accounts (workspace_id, id) on delete cascade not valid',
    );
  }
}

async function withLegacyChannelFeedNightRows(run: () => Promise<unknown>): Promise<void> {
  if (!pool) throw new Error('PostgreSQL test pool was not initialized.');
  await pool.query('alter table crm.channel_feed_nights drop constraint channel_feed_nights_workspace_feed_fk');
  try {
    await run();
  } finally {
    await pool.query(
      'alter table crm.channel_feed_nights add constraint channel_feed_nights_workspace_feed_fk ' +
      'foreign key (workspace_id, feed_id) references crm.channel_feeds (workspace_id, id) on delete cascade not valid',
    );
  }
}

async function withTransaction(run: (client: PoolClient) => Promise<void>): Promise<void> {
  if (!pool) throw new Error('PostgreSQL test pool was not initialized.');
  const client = await pool.connect();
  try {
    await client.query('begin');
    await run(client);
  } finally {
    await client.query('rollback').catch(() => undefined);
    client.release();
  }
}

describe.skipIf(!enabled)('generic write tenant boundaries (PostgreSQL)', () => {
  beforeAll(async () => {
    if (!databaseUrl) return;
    const parsed = new URL(databaseUrl);
    const databaseName = parsed.pathname.slice(1).split('?')[0];
    if (!['localhost', '127.0.0.1', 'postgres'].includes(parsed.hostname) || !databaseName.endsWith('_test')) {
      throw new Error('TENANT_BOUNDARY_TEST_DATABASE_URL must target a disposable local PostgreSQL database whose name ends with _test.');
    }
    pool = new Pool({ connectionString: databaseUrl, max: 2 });
    await pool.query('drop schema if exists crm cascade');
    await pool.query('create schema crm');
    await pool.query(
      'create table crm.users (id text primary key, email text, last_seen_at timestamptz);' +
      'create table crm.workspaces (id text primary key, owner_id text not null, owner_email text, is_demo boolean not null default false);' +
      'create table crm.companies (id text primary key, workspace_id text not null references crm.workspaces(id), name text not null, name_ar text, sector_id text, country_id text, governorate_id text, city_id text, area_id text, source_id text, current_stage_code text, tag_ids text[] not null default \'{}\', is_deleted boolean not null default false, deleted_at timestamptz, updated_at timestamptz not null default now(), last_contact_at timestamptz);' +
      'create table crm.campaigns (id text primary key, workspace_id text not null references crm.workspaces(id), name text not null, status text not null default \'draft\', icp jsonb not null default \'{}\'::jsonb, settings jsonb not null default \'{}\'::jsonb, country_code text, timezone text not null default \'Africa/Cairo\', goal text, started_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());' +
      'create table crm.campaign_steps (id text primary key, workspace_id text not null references crm.workspaces(id), campaign_id text not null references crm.campaigns(id), position integer not null, channel text not null, register text not null, subject text, body text not null, wait_days integer not null default 3, created_at timestamptz not null default now());' +
      'create table crm.campaign_targets (id text primary key, workspace_id text not null references crm.workspaces(id), campaign_id text not null references crm.campaigns(id), company_id text not null references crm.companies(id), contact_id text, channel text not null, address text, domain text, tier text not null, score integer not null default 0, reasons jsonb not null default \'[]\'::jsonb, status text not null default \'queued\', created_at timestamptz not null default now(), unique (campaign_id, company_id, channel));' +
      'create table crm.sectors (id text primary key, workspace_id text not null references crm.workspaces(id), code text, name_ar text, name_en text, level text not null default \'type\', parent_id text, is_active boolean not null default true);' +
      'create table crm.countries (id text primary key, workspace_id text not null references crm.workspaces(id), is_active boolean not null default true);' +
      'create table crm.regions (id text primary key, workspace_id text not null references crm.workspaces(id), country_id text, parent_id text, level text, is_active boolean not null default true);' +
      'create table crm.sources (id text primary key, workspace_id text not null references crm.workspaces(id), is_active boolean not null default true);' +
      'create table crm.import_batches (id text primary key, workspace_id text not null references crm.workspaces(id));' +
      'create table crm.evidence_sources (id text primary key, workspace_id text not null references crm.workspaces(id), url text not null);' +
      'create table crm.competitor_evidence_links (id text primary key, workspace_id text not null references crm.workspaces(id), source_id text not null references crm.evidence_sources(id), entity_type text not null, entity_id text not null);' +
      'create table crm.competitors (id text primary key, workspace_id text not null references crm.workspaces(id), is_deleted boolean not null default false);' +
      'create table crm.competitor_services (id text primary key, workspace_id text not null references crm.workspaces(id), competitor_id text not null references crm.competitors(id), name_en text, source_url text, capability_flags jsonb not null default \'{}\'::jsonb);' +
      'create table crm.competitor_findings (id text primary key, workspace_id text not null references crm.workspaces(id), kind text not null default \'gap\', title text not null, competitor_id text references crm.competitors(id) on delete set null, evidence_source_ids text[] not null default \'{}\', confidence text not null default \'medium\', status text not null default \'new\');' +
      'create table crm.saved_views (id text primary key, workspace_id text not null references crm.workspaces(id), name text not null);' +
      'create table crm.audit_logs (id text primary key, workspace_id text not null, actor_type text not null, actor_label text not null, action text not null, entity text not null, entity_id text not null, previous_values jsonb, new_values jsonb, changed_fields text[] not null default \'{}\', created_at timestamptz not null default now());' +
      'create table crm.tags (id text primary key, workspace_id text not null references crm.workspaces(id));' +
      'create table crm.pipeline_stages (id text primary key, workspace_id text not null references crm.workspaces(id), sector_id text, code text);' +
      'create table crm.contacts (id text primary key, workspace_id text not null references crm.workspaces(id), company_id text not null, is_deleted boolean not null default false);' +
      'create table crm.opportunities (id text primary key, workspace_id text not null references crm.workspaces(id), company_id text not null, sector_id text, stage_id text, stage_code text, is_deleted boolean not null default false);' +
      'create table crm.activities (id text primary key, workspace_id text not null references crm.workspaces(id), company_id text not null, contact_id text, opportunity_id text, is_deleted boolean not null default false);' +
      'create table crm.attachments (id text primary key, workspace_id text not null references crm.workspaces(id), company_id text not null, opportunity_id text, file_name text not null);' +
      'create table crm.campaign_sends (id text primary key, workspace_id text not null references crm.workspaces(id), campaign_id text not null references crm.campaigns(id), target_id text not null references crm.campaign_targets(id), step_id text references crm.campaign_steps(id) on delete set null, channel text not null, address text not null, status text not null default \'queued\', created_at timestamptz not null default now());' +
      'create table crm.jobs (id text primary key, workspace_id text not null references crm.workspaces(id));' +
      'create table crm.job_items (id text primary key, workspace_id text not null references crm.workspaces(id), job_id text not null references crm.jobs(id) on delete cascade, company_id text not null references crm.companies(id) on delete cascade, position integer not null default 0, status text not null default \'pending\');' +
      'create table crm.social_accounts (id text primary key, workspace_id text not null references crm.workspaces(id) on delete cascade, platform text not null, display_name text, company_id text, brand_voice text, timezone text, unique (workspace_id, platform, id));' +
      'create table crm.social_calendars (id text primary key, workspace_id text not null references crm.workspaces(id) on delete cascade, account_id text not null references crm.social_accounts(id) on delete cascade, month date not null, status text not null default \'draft\', brief jsonb not null default \'{}\'::jsonb, provider_id text, model_id text, generated integer not null default 0, planned integer not null default 0, generated_at timestamptz, approved_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());' +
      'create table crm.social_posts (id text primary key, workspace_id text not null references crm.workspaces(id) on delete cascade, calendar_id text not null references crm.social_calendars(id) on delete cascade, account_id text not null references crm.social_accounts(id) on delete cascade, caption text, status text not null default \'draft\', slot_date date not null default current_date, slot_time text not null default \'19:00\');' +
      'create table crm.channel_feeds (id text primary key, workspace_id text not null references crm.workspaces(id) on delete cascade, channel text not null, listing_name text not null, direction text not null, ics_url text, out_token text, last_synced_at timestamptz, last_attempt_at timestamptz, failure_count integer not null default 0, next_attempt_at timestamptz, last_status text not null default \'new\', last_error text, company_id text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());' +
      'create table crm.channel_feed_nights (feed_id text not null references crm.channel_feeds(id) on delete cascade, workspace_id text not null references crm.workspaces(id) on delete cascade, night date not null, source text not null default \'feed\', external_uid text, first_seen_at timestamptz not null default now(), last_seen_at timestamptz not null default now(), primary key (feed_id, night));',
    );
    const workspaceConstraintsMigration = await readFile(
      new URL('../../db/migrations/0025_workspace_qualified_campaign_job_fks.sql', import.meta.url),
      'utf8',
    );
    await pool.query(workspaceConstraintsMigration);
    const oauthStateMigration = await readFile(
      new URL('../../db/migrations/0026_social_oauth_states.sql', import.meta.url),
      'utf8',
    );
    await pool.query(oauthStateMigration);
    const socialChannelMigration = await readFile(
      new URL('../../db/migrations/0027_workspace_qualified_social_channel_fks.sql', import.meta.url),
      'utf8',
    );
    await pool.query(socialChannelMigration);
    const capabilityEvidenceMigration = await readFile(
      new URL('../../db/migrations/0038_capability_evidence_links.sql', import.meta.url),
      'utf8',
    );
    await pool.query(capabilityEvidenceMigration);
  });

  afterAll(async () => {
    await closeDbPool();
    if (pool) {
      await pool.query('drop schema if exists crm cascade');
      await pool.end();
      pool = undefined;
    }
  });


  it('soft-deletes lifecycle-managed records and writes one audit event idempotently', async () => {
    await withTransaction(async (client) => {
      await client.query(
        'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)',
        [workspaceA.uid],
      );
      await client.query(
        'insert into crm.companies (id, workspace_id, name, is_deleted) values ($1, $2, $3, false)',
        ['soft-delete-company', workspaceA.uid, 'Lifecycle company'],
      );

      await executeWriteOps(client, workspaceA, [{
        op: 'delete', collection: 'companies', id: 'soft-delete-company',
      }]);
      await executeWriteOps(client, workspaceA, [{
        op: 'delete', collection: 'companies', id: 'soft-delete-company',
      }]);

      const record = await client.query(
        'select is_deleted, deleted_at from crm.companies where id = $1 and workspace_id = $2',
        ['soft-delete-company', workspaceA.uid],
      );
      expect(record.rows[0].is_deleted).toBe(true);
      expect(record.rows[0].deleted_at).toBeTruthy();

      const audit = await client.query(
        "select action, entity, entity_id, changed_fields from crm.audit_logs where workspace_id = $1 and entity_id = $2",
        [workspaceA.uid, 'soft-delete-company'],
      );
      expect(audit.rows).toEqual([{
        action: 'soft_delete',
        entity: 'companies',
        entity_id: 'soft-delete-company',
        changed_fields: ['isDeleted', 'deletedAt'],
      }]);
    });
  });

  it('keeps company lastContactAt monotonic across concurrent writes', async () => {
    if (!pool) throw new Error('PostgreSQL test pool was not initialized.');
    const workspaceId = 'last-contact-race-workspace';
    const companyId = 'last-contact-race-company';
    const newer = new Date('2026-12-22T10:00:00.000Z');
    const older = new Date('2026-12-01T10:00:00.000Z');
    const assignment = setAssignmentSql('companies', 'last_contact_at', 1);
    await pool.query(
      'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)',
      [workspaceId],
    );
    await pool.query(
      'insert into crm.companies (id, workspace_id, name) values ($1, $2, $3)',
      [companyId, workspaceId, 'Concurrent contact company'],
    );

    const newerWriter = await pool.connect();
    const olderWriter = await pool.connect();
    let newerCommitted = false;
    let olderCommitted = false;
    let olderWrite: Promise<unknown> | undefined;
    try {
      await newerWriter.query('begin');
      await olderWriter.query('begin');
      await newerWriter.query(
        `update crm.companies set ${assignment} where id = $2 and workspace_id = $3`,
        [newer.toISOString(), companyId, workspaceId],
      );
      const { rows } = await olderWriter.query<{ pid: number }>('select pg_backend_pid() as pid');
      olderWrite = olderWriter.query(
        `update crm.companies set ${assignment} where id = $2 and workspace_id = $3`,
        [older.toISOString(), companyId, workspaceId],
      );

      let waitingForCompanyLock = false;
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const waiting = await newerWriter.query<{ wait_event_type: string | null }>(
          'select wait_event_type from pg_stat_activity where pid = $1',
          [rows[0].pid],
        );
        if (waiting.rows[0]?.wait_event_type === 'Lock') {
          waitingForCompanyLock = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(waitingForCompanyLock).toBe(true);

      await newerWriter.query('commit');
      newerCommitted = true;
      await olderWrite;
      await olderWriter.query('commit');
      olderCommitted = true;

      const stored = await newerWriter.query<{ last_contact_at: Date }>(
        'select last_contact_at from crm.companies where id = $1 and workspace_id = $2',
        [companyId, workspaceId],
      );
      expect(stored.rows[0].last_contact_at.toISOString()).toBe(newer.toISOString());
    } finally {
      if (!newerCommitted) await newerWriter.query('rollback').catch(() => undefined);
      if (!olderCommitted) await olderWriter.query('rollback').catch(() => undefined);
      newerWriter.release();
      olderWriter.release();
      await olderWrite?.catch(() => undefined);
      await pool.query('delete from crm.companies where id = $1', [companyId]);
      await pool.query('delete from crm.workspaces where id = $1', [workspaceId]);
    }
  });

  it('keeps generic hard deletion limited to saved-view configuration and audits it', async () => {
    await withTransaction(async (client) => {
      await client.query(
        'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)',
        [workspaceA.uid],
      );
      await client.query(
        'insert into crm.saved_views (id, workspace_id, name) values ($1, $2, $3)',
        ['saved-view-delete', workspaceA.uid, 'Temporary view'],
      );

      await executeWriteOps(client, workspaceA, [{
        op: 'delete', collection: 'savedViews', id: 'saved-view-delete',
      }]);

      const record = await client.query('select id from crm.saved_views where id = $1', ['saved-view-delete']);
      expect(record.rowCount).toBe(0);
      const audit = await client.query(
        "select action, entity, entity_id from crm.audit_logs where workspace_id = $1 and entity_id = $2",
        [workspaceA.uid, 'saved-view-delete'],
      );
      expect(audit.rows).toEqual([{
        action: 'delete', entity: 'saved_views', entity_id: 'saved-view-delete',
      }]);
    });
  });

  it('refuses generic hard deletion for files and business history', async () => {
    await withTransaction(async (client) => {
      await client.query(
        'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)',
        [workspaceA.uid],
      );
      await client.query(
        'insert into crm.attachments (id, workspace_id, company_id, file_name) values ($1, $2, $3, $4)',
        ['attachment-delete-blocked', workspaceA.uid, 'company-ref', 'contract.pdf'],
      );
      await client.query(
        'insert into crm.import_batches (id, workspace_id) values ($1, $2)',
        ['import-delete-blocked', workspaceA.uid],
      );

      await expect(executeWriteOps(client, workspaceA, [{
        op: 'delete', collection: 'attachments', id: 'attachment-delete-blocked',
      }])).rejects.toMatchObject({ status: 403, code: 'LIFECYCLE_DELETE_REQUIRES_HANDLER' });
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'delete', collection: 'importBatches', id: 'import-delete-blocked',
      }])).rejects.toMatchObject({ status: 403, code: 'LIFECYCLE_DELETE_REQUIRES_HANDLER' });

      const attachments = await client.query('select id from crm.attachments where id = $1', ['attachment-delete-blocked']);
      const imports = await client.query('select id from crm.import_batches where id = $1', ['import-delete-blocked']);
      expect(attachments.rowCount).toBe(1);
      expect(imports.rowCount).toBe(1);
    });
  });

  it('refuses a competitor service attached to another workspace\'s competitor', async () => {
    await withTransaction(async (client) => {
      await client.query(
        'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false), ($2, $2, false)',
        [workspaceA.uid, workspaceB.uid],
      );
      await client.query(
        "insert into crm.competitors (id, workspace_id, is_deleted) values ('competitor-a', $1, false), ('competitor-b', $2, false)",
        [workspaceA.uid, workspaceB.uid],
      );

      await client.query('savepoint competitor_service_write');
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'set',
        collection: 'competitorServices',
        id: 'foreign-service',
        data: { competitorId: 'competitor-b', nameEn: 'Foreign service' },
      }])).rejects.toMatchObject({ status: 400, code: 'INVALID_RELATIONSHIP' });
      await client.query('rollback to savepoint competitor_service_write');

      await executeWriteOps(client, workspaceA, [{
        op: 'set',
        collection: 'competitorServices',
        id: 'own-service',
        data: { competitorId: 'competitor-a', nameEn: 'Own service' },
      }]);
      const services = await client.query(
        'select id from crm.competitor_services where workspace_id = $1',
        [workspaceA.uid],
      );
      expect(services.rows).toEqual([{ id: 'own-service' }]);
    });
  });

  it('refuses a finding that cites another workspace\'s evidence source', async () => {
    await withTransaction(async (client) => {
      await client.query(
        'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false), ($2, $2, false)',
        [workspaceA.uid, workspaceB.uid],
      );
      await client.query(
        "insert into crm.evidence_sources (id, workspace_id, url) values ('source-a', $1, 'https://a.example/page'), ('source-b', $2, 'https://b.example/page')",
        [workspaceA.uid, workspaceB.uid],
      );

      await client.query('savepoint finding_write');
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'set',
        collection: 'competitorFindings',
        id: 'foreign-finding',
        data: { title: 'Cites another workspace', evidenceSourceIds: ['source-a', 'source-b'] },
      }])).rejects.toMatchObject({ status: 400, code: 'INVALID_RELATIONSHIP' });
      await client.query('rollback to savepoint finding_write');

      await executeWriteOps(client, workspaceA, [{
        op: 'set',
        collection: 'competitorFindings',
        id: 'own-finding',
        data: { title: 'Cites its own evidence', evidenceSourceIds: ['source-a'] },
      }]);
      const findings = await client.query(
        'select id, evidence_source_ids from crm.competitor_findings where workspace_id = $1',
        [workspaceA.uid],
      );
      expect(findings.rows).toEqual([{ id: 'own-finding', evidence_source_ids: ['source-a'] }]);
    });
  });

  it('counts only the evidence that supports the capability it is attached to', async () => {
    await withTransaction(async (client) => {
      await client.query(
        'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)',
        [workspaceA.uid],
      );
      await client.query(
        "insert into crm.competitors (id, workspace_id, is_deleted) values ('capability-competitor', $1, false)",
        [workspaceA.uid],
      );
      await client.query(
        "insert into crm.evidence_sources (id, workspace_id, url) values " +
        "('source-row', $1, 'https://a.example/row'), ('source-other', $1, 'https://a.example/other')",
        [workspaceA.uid],
      );
      // One row recording two capabilities, both read from the page it names.
      await client.query(
        "insert into crm.competitor_services (id, workspace_id, competitor_id, name_en, source_url, capability_flags) values " +
        "('capability-service', $1, 'capability-competitor', 'Imported row', 'https://a.example/row', " +
        "'{\"onlinePayment\": {\"state\": \"no\"}, \"mobileApp\": {\"state\": \"no\"}}'::jsonb)",
        [workspaceA.uid],
      );
      await client.query(
        "insert into crm.competitor_evidence_links (id, workspace_id, source_id, entity_type, entity_id) values " +
        "('link-row', $1, 'source-row', 'competitor', 'capability-competitor')",
        [workspaceA.uid],
      );
      // A second source that documents the mobile app and says nothing about payments.
      await client.query(
        "insert into crm.competitor_evidence_links (id, workspace_id, source_id, entity_type, entity_id, capability_key) values " +
        "('link-mobile', $1, 'source-other', 'service', 'capability-service', 'mobileApp')",
        [workspaceA.uid],
      );

      const result = await runCompetitorCoverage(workspaceA, client as unknown as Pool);
      const rows = (result.body as { capabilities: Array<{ capability: string; evidenceSourceIds: string[] }> }).capabilities;
      const evidenceFor = (capability: string) => [...(rows.find((row) => row.capability === capability)?.evidenceSourceIds ?? [])].sort();

      // The row's own source substantiates both flags; the mobile-app page substantiates only its own.
      expect(evidenceFor('onlinePayment')).toEqual(['source-row']);
      expect(evidenceFor('mobileApp')).toEqual(['source-other', 'source-row']);
    });
  });

  it('returns nothing that belongs to another workspace', async () => {
    await withTransaction(async (client) => {
      await client.query(
        'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false), ($2, $2, false)',
        [workspaceA.uid, workspaceB.uid],
      );
      await client.query(
        "insert into crm.competitors (id, workspace_id, is_deleted) values ('own-competitor', $1, false), ('foreign-competitor', $2, false)",
        [workspaceA.uid, workspaceB.uid],
      );
      await client.query(
        "insert into crm.evidence_sources (id, workspace_id, url) values ('own-source', $1, 'https://a.example/page'), ('foreign-source', $2, 'https://b.example/page')",
        [workspaceA.uid, workspaceB.uid],
      );
      await client.query(
        "insert into crm.competitor_services (id, workspace_id, competitor_id, name_en, source_url, capability_flags) values " +
        "('own-service', $1, 'own-competitor', 'Own row', 'https://a.example/page', '{\"onlinePayment\": {\"state\": \"no\"}}'::jsonb), " +
        "('foreign-service', $2, 'foreign-competitor', 'Foreign row', 'https://b.example/page', '{\"onlinePayment\": {\"state\": \"no\"}}'::jsonb)",
        [workspaceA.uid, workspaceB.uid],
      );
      await client.query(
        "insert into crm.competitor_evidence_links (id, workspace_id, source_id, entity_type, entity_id, capability_key) values " +
        "('own-link', $1, 'own-source', 'service', 'own-service', 'onlinePayment'), " +
        "('foreign-link', $2, 'foreign-source', 'service', 'foreign-service', 'onlinePayment')",
        [workspaceA.uid, workspaceB.uid],
      );

      const result = await runCompetitorCoverage(workspaceA, client as unknown as Pool);
      const row = (result.body as { capabilities: Array<{ capability: string; total: number; evidenceSourceIds: string[] }> }).capabilities[0];

      // One service in this workspace, one source, and nothing of the other workspace's in either.
      expect(row?.capability).toBe('onlinePayment');
      expect(row?.total).toBe(1);
      expect(row?.evidenceSourceIds).toEqual(['own-source']);
    });
  });

  it('backfills capability links for imported rows and leaves a linked row alone', async () => {
    await withTransaction(async (client) => {
      await client.query(
        'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)',
        [workspaceA.uid],
      );
      await client.query(
        "insert into crm.competitors (id, workspace_id, is_deleted) values ('backfill-competitor', $1, false)",
        [workspaceA.uid],
      );
      await client.query(
        "insert into crm.evidence_sources (id, workspace_id, url) values ('backfill-source', $1, 'https://a.example/backfill')",
        [workspaceA.uid],
      );
      await client.query(
        "insert into crm.competitor_services (id, workspace_id, competitor_id, name_en, source_url, capability_flags) values " +
        "('backfill-service', $1, 'backfill-competitor', 'Imported before links carried a capability', 'https://a.example/backfill', " +
        "'{\"onlinePayment\": {\"state\": \"no\"}, \"mobileApp\": {\"state\": \"no\"}, \"guestPortal\": {\"state\": \"unknown\"}}'::jsonb)",
        [workspaceA.uid],
      );
      await client.query(
        "insert into crm.competitor_evidence_links (id, workspace_id, source_id, entity_type, entity_id) values " +
        "('backfill-competitor-link', $1, 'backfill-source', 'competitor', 'backfill-competitor')",
        [workspaceA.uid],
      );

      // Recreate the pre-0038 uniqueness rule. Applying 0038 must replace it before
      // backfilling two capabilities from the same source onto the same service.
      await client.query(
        'create unique index competitor_evidence_ws_unique on crm.competitor_evidence_links (workspace_id, source_id, entity_type, entity_id)',
      );

      const migration = await readFile(
        new URL('../../db/migrations/0038_capability_evidence_links.sql', import.meta.url),
        'utf8',
      );
      await client.query(migration);

      const links = async () => (await client.query(
        "select source_id, entity_type, entity_id, capability_key from crm.competitor_evidence_links " +
        "where workspace_id = $1 and entity_type = 'service' order by capability_key",
        [workspaceA.uid],
      )).rows;
      // One link for each non-unknown capability, none for the unknown one.
      expect(await links()).toEqual([
        { source_id: 'backfill-source', entity_type: 'service', entity_id: 'backfill-service', capability_key: 'mobileApp' },
        { source_id: 'backfill-source', entity_type: 'service', entity_id: 'backfill-service', capability_key: 'onlinePayment' },
      ]);

      // Running it again changes nothing: every capability link remains unchanged.
      const linksBeforeSecondRun = await links();
      await client.query(migration);
      expect(await links()).toEqual(linksBeforeSecondRun);
    });
  });

  it('refuses an evidence link that points at another workspace\'s source', async () => {
    await withTransaction(async (client) => {
      await client.query(
        'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false), ($2, $2, false)',
        [workspaceA.uid, workspaceB.uid],
      );
      await client.query(
        "insert into crm.evidence_sources (id, workspace_id, url) values ('source-a', $1, 'https://a.example/page'), ('source-b', $2, 'https://b.example/page')",
        [workspaceA.uid, workspaceB.uid],
      );

      await client.query('savepoint evidence_link_write');
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'set',
        collection: 'competitorEvidenceLinks',
        id: 'foreign-evidence-link',
        data: { sourceId: 'source-b', entityType: 'competitor', entityId: 'competitor-1' },
      }])).rejects.toMatchObject({ status: 400, code: 'INVALID_RELATIONSHIP' });
      await client.query('rollback to savepoint evidence_link_write');

      await executeWriteOps(client, workspaceA, [{
        op: 'set',
        collection: 'competitorEvidenceLinks',
        id: 'own-evidence-link',
        data: { sourceId: 'source-a', entityType: 'competitor', entityId: 'competitor-1' },
      }]);
      const links = await client.query(
        'select id, source_id from crm.competitor_evidence_links where workspace_id = $1',
        [workspaceA.uid],
      );
      expect(links.rows).toEqual([{ id: 'own-evidence-link', source_id: 'source-a' }]);
    });
  });

  it('does not soft-delete another workspace record or emit an audit event', async () => {
    await withTransaction(async (client) => {
      await client.query(
        'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false), ($2, $2, false)',
        [workspaceA.uid, workspaceB.uid],
      );
      await client.query(
        'insert into crm.companies (id, workspace_id, name, is_deleted) values ($1, $2, $3, false)',
        ['foreign-delete-company', workspaceB.uid, 'Foreign company'],
      );

      await executeWriteOps(client, workspaceA, [{
        op: 'delete', collection: 'companies', id: 'foreign-delete-company',
      }]);

      const record = await client.query('select is_deleted from crm.companies where id = $1', ['foreign-delete-company']);
      expect(record.rows[0].is_deleted).toBe(false);
      const audit = await client.query('select id from crm.audit_logs where entity_id = $1', ['foreign-delete-company']);
      expect(audit.rowCount).toBe(0);
    });
  });


  it('atomically consumes a persisted OAuth state once across concurrent callbacks', async () => {
    if (!pool) throw new Error('PostgreSQL test pool was not initialized.');
    const previousSecret = process.env.META_APP_SECRET;
    process.env.META_APP_SECRET = 'postgres-oauth-state-test-secret';
    const workspaceId = 'oauth-state-tenant';
    try {
      await pool.query(
        'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)',
        [workspaceId],
      );
      const state = signOAuthState(workspaceId, 'account-1');
      expect(state).toBeTruthy();
      const registered = await registerOAuthState(state as string, pool);
      expect(registered).toBe(true);

      const [first, second] = await Promise.all([
        consumeOAuthState(state as string, pool),
        consumeOAuthState(state as string, pool),
      ]);
      expect([first, second].filter(Boolean)).toHaveLength(1);

      const stored = await pool.query(
        'select state_hash, workspace_id, account_id, consumed_at from crm.social_oauth_states where workspace_id = $1',
        [workspaceId],
      );
      expect(stored.rows).toHaveLength(1);
      expect(stored.rows[0].state_hash).not.toBe(state);
      expect(stored.rows[0].state_hash).toMatch(/^[a-f0-9]{64}$/);
      expect(stored.rows[0].account_id).toBe('account-1');
      expect(stored.rows[0].consumed_at).toBeTruthy();
    } finally {
      await pool.query('delete from crm.workspaces where id = $1', [workspaceId]);
      if (previousSecret === undefined) delete process.env.META_APP_SECRET;
      else process.env.META_APP_SECRET = previousSecret;
    }
  });

  it('rejects foreign and deleted campaign target companies before creating any campaign rows', async () => {
    const campaignOwner: AuthUser = { uid: 'campaign-owner-b', email: 'campaign-b@example.test', emailVerified: true };
    const foreignOwner: AuthUser = { uid: 'campaign-owner-a', email: 'campaign-a@example.test', emailVerified: true };
    if (!pool) throw new Error('PostgreSQL test pool was not initialized.');
    await pool.query(
      'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false), ($2, $2, false)',
      [foreignOwner.uid, campaignOwner.uid],
    );
    await pool.query(
      'insert into crm.companies (id, workspace_id, name, name_ar, is_deleted) values ($1, $2, $3, $4, false), ($5, $6, $7, $8, true)',
      ['foreign-company', foreignOwner.uid, 'Foreign company', 'شركة خارجية', 'deleted-company', campaignOwner.uid, 'Deleted company', 'شركة محذوفة'],
    );

    const result = await saveCampaign(campaignOwner, {
      id: 'invalid-target-campaign',
      name: 'Must not persist',
      steps: [{ channel: 'email', register: 'formal', body: 'Hello' }],
      targets: [
        { companyId: 'foreign-company', channel: 'email', tier: 'A' },
        { companyId: 'deleted-company', channel: 'email', tier: 'B' },
      ],
    });

    expect(result.status).toBe(400);
    expect(result.body).toMatchObject({ code: 'invalid_targets' });
    const campaign = await pool.query('select id from crm.campaigns where id = $1', ['invalid-target-campaign']);
    const targets = await pool.query('select id from crm.campaign_targets where campaign_id = $1', ['invalid-target-campaign']);
    expect(campaign.rowCount).toBe(0);
    expect(targets.rowCount).toBe(0);
  });

  it('still saves a campaign when every target company is active in the same workspace', async () => {
    const campaignOwner: AuthUser = { uid: 'valid-campaign-owner', email: 'valid@example.test', emailVerified: true };
    if (!pool) throw new Error('PostgreSQL test pool was not initialized.');
    await pool.query(
      'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)',
      [campaignOwner.uid],
    );
    await pool.query(
      'insert into crm.companies (id, workspace_id, name, name_ar, is_deleted) values ($1, $2, $3, $4, false)',
      ['owned-active-company', campaignOwner.uid, 'Owned active company', 'شركة مملوكة'],
    );

    const result = await saveCampaign(campaignOwner, {
      id: 'valid-target-campaign',
      name: 'Valid campaign',
      steps: [{ channel: 'email', register: 'formal', body: 'Hello' }],
      targets: [{ companyId: 'owned-active-company', channel: 'email', tier: 'A' }],
    });

    expect(result.status).toBe(200);
    const targets = await pool.query(
      'select company_id, workspace_id from crm.campaign_targets where campaign_id = $1',
      ['valid-target-campaign'],
    );
    expect(targets.rows).toEqual([{ company_id: 'owned-active-company', workspace_id: campaignOwner.uid }]);

    const approval = await approveCampaign(campaignOwner, { id: 'valid-target-campaign' });
    expect(approval.status).toBe(200);
    const approved = await pool.query('select status from crm.campaigns where id = $1', ['valid-target-campaign']);
    expect(approved.rows[0]).toEqual({ status: 'approved' });
  });

  it('refuses to approve a draft campaign with a historical cross-workspace target', async () => {
    const campaignOwner: AuthUser = { uid: 'approval-owner-a', email: 'approval-a@example.test', emailVerified: true };
    const foreignOwner: AuthUser = { uid: 'approval-owner-b', email: 'approval-b@example.test', emailVerified: true };
    if (!pool) throw new Error('PostgreSQL test pool was not initialized.');
    await pool.query(
      'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false), ($2, $2, false)',
      [campaignOwner.uid, foreignOwner.uid],
    );
    await pool.query(
      'insert into crm.companies (id, workspace_id, name, is_deleted) values ($1, $2, $3, false)',
      ['approval-foreign-company', foreignOwner.uid, 'Foreign company'],
    );
    await pool.query(
      'insert into crm.campaigns (id, workspace_id, name) values ($1, $2, $3)',
      ['campaign-with-corrupt-target', campaignOwner.uid, 'Corrupt draft'],
    );
    await pool.query(
      'insert into crm.campaign_steps (id, workspace_id, campaign_id, position, channel, register, body) values ($1, $2, $3, 0, $4, $5, $6)',
      ['approval-step', campaignOwner.uid, 'campaign-with-corrupt-target', 'email', 'formal', 'Hello'],
    );
    await withLegacyCampaignTargetRows(() => pool!.query(
      'insert into crm.campaign_targets (id, workspace_id, campaign_id, company_id, channel, tier) values ($1, $2, $3, $4, $5, $6)',
      ['approval-target', campaignOwner.uid, 'campaign-with-corrupt-target', 'approval-foreign-company', 'email', 'A'],
    ));

    const result = await approveCampaign(campaignOwner, { id: 'campaign-with-corrupt-target' });
    expect(result.status).toBe(409);
    expect(result.body).toMatchObject({ code: 'invalid_targets' });
    const stored = await pool.query('select status from crm.campaigns where id = $1', ['campaign-with-corrupt-target']);
    expect(stored.rows[0]).toEqual({ status: 'draft' });
  });

  it('refuses campaign approval when a target contact belongs to another company', async () => {
    const campaignOwner: AuthUser = { uid: 'contact-approval-owner', email: 'contact-approval@example.test', emailVerified: true };
    if (!pool) throw new Error('PostgreSQL test pool was not initialized.');
    await pool.query(
      'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)',
      [campaignOwner.uid],
    );
    await pool.query(
      'insert into crm.companies (id, workspace_id, name, is_deleted) values ($1, $2, $3, false), ($4, $2, $5, false)',
      ['contact-company-a', campaignOwner.uid, 'Company A', 'contact-company-b', 'Company B'],
    );
    await pool.query(
      'insert into crm.contacts (id, workspace_id, company_id, is_deleted) values ($1, $2, $3, false)',
      ['contact-from-company-b', campaignOwner.uid, 'contact-company-b'],
    );
    await pool.query(
      'insert into crm.campaigns (id, workspace_id, name) values ($1, $2, $3)',
      ['campaign-contact-mismatch', campaignOwner.uid, 'Contact mismatch'],
    );
    await pool.query(
      'insert into crm.campaign_steps (id, workspace_id, campaign_id, position, channel, register, body) values ($1, $2, $3, 0, $4, $5, $6)',
      ['contact-mismatch-step', campaignOwner.uid, 'campaign-contact-mismatch', 'email', 'formal', 'Hello'],
    );
    await pool.query(
      'insert into crm.campaign_targets (id, workspace_id, campaign_id, company_id, contact_id, channel, tier) values ($1, $2, $3, $4, $5, $6, $7)',
      ['contact-mismatch-target', campaignOwner.uid, 'campaign-contact-mismatch', 'contact-company-a', 'contact-from-company-b', 'email', 'A'],
    );

    const result = await approveCampaign(campaignOwner, { id: 'campaign-contact-mismatch' });
    expect(result.status).toBe(409);
    expect(result.body).toMatchObject({ code: 'invalid_targets' });
    const stored = await pool.query('select status from crm.campaigns where id = $1', ['campaign-contact-mismatch']);
    expect(stored.rows[0]).toEqual({ status: 'draft' });
  });

  it('does not disclose a foreign company through a corrupted campaign target', async () => {
    const campaignOwner: AuthUser = { uid: 'detail-owner-a', email: 'detail-a@example.test', emailVerified: true };
    const foreignOwner: AuthUser = { uid: 'detail-owner-b', email: 'detail-b@example.test', emailVerified: true };
    if (!pool) throw new Error('PostgreSQL test pool was not initialized.');
    await pool.query(
      'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false), ($2, $2, false)',
      [campaignOwner.uid, foreignOwner.uid],
    );
    await pool.query(
      'insert into crm.companies (id, workspace_id, name, name_ar, is_deleted) values ($1, $2, $3, $4, false), ($5, $6, $7, $8, false)',
      ['foreign-company-detail', foreignOwner.uid, 'Private foreign company', 'اسم شركة خاص', 'owned-company-detail', campaignOwner.uid, 'Owned company', 'شركة مملوكة'],
    );
    // Deliberately corrupt a contact reference: its workspace does not match the target's workspace.
    await pool.query(
      'insert into crm.contacts (id, workspace_id, company_id, is_deleted) values ($1, $2, $3, false)',
      ['foreign-contact-detail', foreignOwner.uid, 'owned-company-detail'],
    );
    await pool.query(
      'insert into crm.campaigns (id, workspace_id, name) values ($1, $2, $3)',
      ['campaign-a-detail', campaignOwner.uid, 'Workspace A campaign'],
    );
    await withLegacyCampaignTargetRows(async () => {
      await pool!.query(
        'insert into crm.campaign_targets (id, workspace_id, campaign_id, company_id, contact_id, channel, address, domain, tier) values ($1, $2, $3, $4, $5, $6, $7, $8, $9), ($10, $2, $3, $11, $12, $6, $13, $14, $15)',
        ['corrupt-target', campaignOwner.uid, 'campaign-a-detail', 'foreign-company-detail', 'foreign-contact-id', 'email', 'private@foreign.example', 'foreign.example', 'A',
         'corrupt-contact-target', 'owned-company-detail', 'foreign-contact-detail', 'private-contact@foreign.example', 'foreign-contact.example', 'B'],
      );
      await pool!.query(
        'insert into crm.campaign_steps (id, workspace_id, campaign_id, position, channel, register, body) values ($1, $2, $3, 0, $4, $5, $6)',
        ['foreign-step', foreignOwner.uid, 'campaign-a-detail', 'email', 'formal', 'must not be returned'],
      );
    });

    const result = await getCampaign(campaignOwner, { id: 'campaign-a-detail' });
    expect(result.status).toBe(200);
    const body = result.body as { targets: Array<Record<string, unknown>>; steps: unknown[] };
    expect(body.targets).toHaveLength(2);
    const foreignCompanyTarget = body.targets.find((target) => target.id === 'corrupt-target');
    const foreignContactTarget = body.targets.find((target) => target.id === 'corrupt-contact-target');
    expect(foreignCompanyTarget).toMatchObject({ company_id: null, contact_id: null, address: null, domain: null, name_ar: null });
    expect(foreignContactTarget).toMatchObject({ company_id: 'owned-company-detail', contact_id: null, address: null, domain: null, name_ar: 'شركة مملوكة' });
    expect(body.steps).toHaveLength(0);
  });

  it('rejects foreign parent references and cross-company activity relationships atomically', async () => {
    await withTransaction(async (client) => {
      await client.query(
        'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false), ($2, $2, false)',
        [workspaceA.uid, workspaceB.uid],
      );
      await client.query(
        'insert into crm.companies (id, workspace_id, name) values ($1, $2, $3), ($4, $5, $6)',
        ['company-a', workspaceA.uid, 'Company A', 'company-b', workspaceA.uid, 'Company B'],
      );
      await client.query('insert into crm.companies (id, workspace_id, name) values ($1, $2, $3)', ['foreign-company-relationship', workspaceB.uid, 'Foreign company']);
      await client.query('savepoint generic_write_batch');
      await expect(executeWriteOps(client, workspaceA, [
        { op: 'set', collection: 'companies', id: 'batch-company', data: { name: 'Must roll back' } },
        { op: 'set', collection: 'contacts', id: 'foreign-contact', data: { companyId: 'foreign-company-relationship' } },
      ])).rejects.toMatchObject({ status: 400, code: 'INVALID_RELATIONSHIP' });
      // runWrite owns the transaction and rolls it back on any operation failure.
      // A savepoint models that boundary while keeping this test's outer fixture transaction alive.
      await client.query('rollback to savepoint generic_write_batch');
      const rolledBack = await client.query('select id from crm.companies where id = $1', ['batch-company']);
      expect(rolledBack.rowCount).toBe(0);
      await client.query('insert into crm.contacts (id, workspace_id, company_id) values ($1, $2, $3)', ['contact-a', workspaceA.uid, 'company-a']);
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'set', collection: 'activities', id: 'mismatched-activity', data: { companyId: 'company-b', contactId: 'contact-a' },
      }])).rejects.toMatchObject({ status: 400, code: 'RELATIONSHIP_MISMATCH' });
      await client.query(
        'insert into crm.opportunities (id, workspace_id, company_id) values ($1, $2, $3)',
        ['opportunity-b', workspaceA.uid, 'company-b'],
      );
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'set', collection: 'activities', id: 'mismatched-opportunity-activity',
        data: { companyId: 'company-a', opportunityId: 'opportunity-b' },
      }])).rejects.toMatchObject({ status: 400, code: 'RELATIONSHIP_MISMATCH' });
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'set', collection: 'attachments', id: 'mismatched-attachment',
        data: { companyId: 'company-a', opportunityId: 'opportunity-b', fileName: 'contract.pdf' },
      }])).rejects.toMatchObject({ status: 400, code: 'RELATIONSHIP_MISMATCH' });
      const rows = await client.query(
        "select id from crm.contacts where id = 'foreign-contact' union all select id from crm.activities where id in ('mismatched-activity', 'mismatched-opportunity-activity') union all select id from crm.attachments where id = 'mismatched-attachment'",
      );
      expect(rows.rowCount).toBe(0);
    });
  });

  it('rejects inactive sectors, countries, regions, and sources as relationship targets', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)', [workspaceA.uid]);
      await client.query('insert into crm.sectors (id, workspace_id, is_active) values ($1, $2, false), ($3, $2, true)', ['inactive-sector', workspaceA.uid, 'active-sector']);
      await client.query('insert into crm.countries (id, workspace_id, is_active) values ($1, $2, false), ($3, $2, true)', ['inactive-country', workspaceA.uid, 'active-country']);
      await client.query('insert into crm.regions (id, workspace_id, country_id, parent_id, level, is_active) values ($1, $2, $3, null, $4, false)', ['inactive-region', workspaceA.uid, 'active-country', 'governorate']);
      await client.query('insert into crm.sources (id, workspace_id, is_active) values ($1, $2, false)', ['inactive-source', workspaceA.uid]);

      const invalidReferences = [
        { id: 'inactive-sector-company', data: { name: 'Invalid sector', sectorId: 'inactive-sector' } },
        { id: 'inactive-country-company', data: { name: 'Invalid country', countryId: 'inactive-country' } },
        { id: 'inactive-region-company', data: { name: 'Invalid region', countryId: 'active-country', governorateId: 'inactive-region' } },
        { id: 'inactive-source-company', data: { name: 'Invalid source', sourceId: 'inactive-source' } },
      ];
      for (const item of invalidReferences) {
        await expect(executeWriteOps(client, workspaceA, [{
          op: 'set', collection: 'companies', id: item.id, data: item.data,
        }])).rejects.toMatchObject({ status: 400, code: 'INVALID_RELATIONSHIP' });
      }
      const stored = await client.query(
        'select id from crm.companies where id = any($1::text[])',
        [invalidReferences.map((item) => item.id)],
      );
      expect(stored.rowCount).toBe(0);

      // Existing historical links remain editable after a lookup is deactivated,
      // but a new reassignment to that inactive lookup is refused.
      await client.query(
        'insert into crm.companies (id, workspace_id, name, sector_id) values ($1, $2, $3, $4), ($5, $2, $6, $7)',
        ['legacy-inactive-sector-company', workspaceA.uid, 'Legacy inactive sector', 'inactive-sector',
          'active-sector-company', 'Active sector company', 'active-sector'],
      );
      await executeWriteOps(client, workspaceA, [{
        op: 'update', collection: 'companies', id: 'legacy-inactive-sector-company',
        data: { name: 'Legacy company updated' },
      }]);
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'update', collection: 'companies', id: 'active-sector-company',
        data: { sectorId: 'inactive-sector' },
      }])).rejects.toMatchObject({ status: 400, code: 'INVALID_RELATIONSHIP' });
      const legacy = await client.query('select name from crm.companies where id = $1', ['legacy-inactive-sector-company']);
      expect(legacy.rows[0]).toEqual({ name: 'Legacy company updated' });

      await client.query(
        'insert into crm.regions (id, workspace_id, country_id, parent_id, level, is_active) values ($1, $2, $3, null, $4, true), ($5, $2, $3, $1, $6, false), ($7, $2, $3, $5, $8, true)',
        ['active-governorate', workspaceA.uid, 'active-country', 'governorate', 'inactive-city', 'city', 'active-area', 'area'],
      );
      await client.query(
        'insert into crm.companies (id, workspace_id, name, country_id, city_id) values ($1, $2, $3, $4, $5)',
        ['inactive-city-existing-company', workspaceA.uid, 'Inactive city legacy', 'active-country', 'inactive-city'],
      );
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'update', collection: 'companies', id: 'inactive-city-existing-company',
        data: { areaId: 'active-area' },
      }])).rejects.toMatchObject({ status: 400, code: 'INVALID_RELATIONSHIP' });
    });
  });

  it('allows reconciliation from a city to a governorate-parented area', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)', [workspaceA.uid]);
      await client.query('insert into crm.countries (id, workspace_id) values ($1, $2)', ['country-a', workspaceA.uid]);
      await client.query(
        'insert into crm.regions (id, workspace_id, country_id, parent_id, level) values ($1, $2, $3, null, $4), ($5, $2, $3, $1, $6), ($7, $2, $3, $1, $8)',
        ['governorate-a', workspaceA.uid, 'country-a', 'governorate', 'city-a', 'city', 'area-under-governorate', 'area'],
      );
      await client.query(
        'insert into crm.companies (id, workspace_id, name, country_id, governorate_id, city_id, area_id) values ($1, $2, $3, $4, $5, $6, $7)',
        ['legacy-area-company', workspaceA.uid, 'Legacy area company', 'country-a', 'governorate-a', 'city-a', 'area-under-governorate'],
      );

      await expect(executeWriteOps(client, workspaceA, [{
        op: 'update', collection: 'companies', id: 'legacy-area-company',
        data: { cityId: null, name: 'Updated legacy area company' },
      }])).resolves.toBeUndefined();
      const stored = await client.query('select name, city_id, area_id from crm.companies where id = $1', ['legacy-area-company']);
      expect(stored.rows[0]).toMatchObject({
        name: 'Updated legacy area company',
        city_id: null,
        area_id: 'area-under-governorate',
      });
    });
  });

  it('rejects a company city that is not a child of its selected governorate', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)', [workspaceA.uid]);
      await client.query('insert into crm.countries (id, workspace_id) values ($1, $2)', ['country-a', workspaceA.uid]);
      await client.query(
        'insert into crm.regions (id, workspace_id, country_id, parent_id, level) values ($1, $2, $3, null, $4), ($5, $2, $3, null, $4), ($6, $2, $3, $5, $7)',
        ['governorate-a', workspaceA.uid, 'country-a', 'governorate', 'governorate-b', 'city-under-b', 'city'],
      );
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'set', collection: 'companies', id: 'wrong-city-company',
        data: { name: 'Wrong city', countryId: 'country-a', governorateId: 'governorate-a', cityId: 'city-under-b' },
      }])).rejects.toMatchObject({ status: 400, code: 'RELATIONSHIP_MISMATCH' });
      const stored = await client.query('select id from crm.companies where id = $1', ['wrong-city-company']);
      expect(stored.rowCount).toBe(0);
    });
  });

  it('rejects a selected city with an invalid parent even when no governorate is selected on the company', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)', [workspaceA.uid]);
      await client.query('insert into crm.countries (id, workspace_id) values ($1, $2)', ['country-a', workspaceA.uid]);
      await client.query(
        'insert into crm.regions (id, workspace_id, country_id, parent_id, level) values ($1, $2, $3, null, $4), ($5, $2, $3, $1, $6)',
        ['governorate-a', workspaceA.uid, 'country-a', 'governorate', 'invalid-city-parent', 'area'],
      );
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'set', collection: 'companies', id: 'invalid-city-chain-company',
        data: { name: 'Invalid city chain', countryId: 'country-a', cityId: 'invalid-city-parent' },
      }])).rejects.toMatchObject({ status: 400, code: 'RELATIONSHIP_MISMATCH' });
    });
  });

  it('rejects region records whose parent is not exactly one level above in the same country', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)', [workspaceA.uid]);
      await client.query('insert into crm.countries (id, workspace_id) values ($1, $2)', ['country-a', workspaceA.uid]);
      await client.query(
        'insert into crm.regions (id, workspace_id, country_id, parent_id, level) values ($1, $2, $3, null, $4), ($5, $2, $3, $1, $6)',
        ['governorate-a', workspaceA.uid, 'country-a', 'governorate', 'area-parent', 'area'],
      );
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'set', collection: 'regions', id: 'city-with-area-parent',
        data: { countryId: 'country-a', parentId: 'area-parent', level: 'city' },
      }])).rejects.toMatchObject({ status: 400, code: 'RELATIONSHIP_MISMATCH' });
    });
  });

  it('prevents deactivating a region while active child regions still reference it', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)', [workspaceA.uid]);
      await client.query('insert into crm.countries (id, workspace_id) values ($1, $2)', ['region-deactivation-country', workspaceA.uid]);
      await client.query(
        'insert into crm.regions (id, workspace_id, country_id, parent_id, level, is_active) values ($1, $2, $3, null, $4, true), ($5, $2, $3, $1, $6, true)',
        ['active-governorate', workspaceA.uid, 'region-deactivation-country', 'governorate', 'active-city', 'city'],
      );

      await expect(executeWriteOps(client, workspaceA, [{
        op: 'update', collection: 'regions', id: 'active-governorate', data: { isActive: false },
      }])).rejects.toMatchObject({ status: 409, code: 'REGION_HAS_ACTIVE_CHILDREN' });

      const stored = await client.query('select is_active from crm.regions where id = $1', ['active-governorate']);
      expect(stored.rows[0]).toEqual({ is_active: true });
    });
  });

  it('keeps the market tree in its three levels and lets records point at types only', async () => {
    await withTransaction(async (client) => {
      const write = (op: 'set' | 'update', collection: string, id: string, data: Record<string, unknown>) =>
        executeWriteOps(client, workspaceA, [{ op, collection, id, data }]);
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false), ($2, $2, false)', [workspaceA.uid, workspaceB.uid]);
      await client.query("insert into crm.sectors (id, workspace_id, level) values ('foreign-business', $1, 'business')", [workspaceB.uid]);

      await write('set', 'sectors', 'proptech', { level: 'business' });
      await write('set', 'sectors', 'hospitality', { level: 'niche', parentId: 'proptech' });
      await write('set', 'sectors', 'hotels', {});
      await write('update', 'sectors', 'hotels', { parentId: 'hospitality' });

      const mismatch = { status: 400, code: 'RELATIONSHIP_MISMATCH' };
      await expect(write('set', 'sectors', 'lost-niche', { level: 'niche' })).rejects.toMatchObject(mismatch);
      await expect(write('set', 'sectors', 'deep-business', { level: 'business', parentId: 'proptech' })).rejects.toMatchObject(mismatch);
      await expect(write('set', 'sectors', 'high-type', { level: 'type', parentId: 'proptech' })).rejects.toMatchObject(mismatch);
      await expect(write('update', 'sectors', 'hotels', { level: 'niche' })).rejects.toMatchObject(mismatch);
      await expect(write('set', 'sectors', 'thief', { level: 'niche', parentId: 'foreign-business' }))
        .rejects.toMatchObject({ status: 400, code: 'INVALID_RELATIONSHIP' });
      await expect(write('update', 'sectors', 'hospitality', { isActive: false }))
        .rejects.toMatchObject({ status: 409, code: 'SECTOR_HAS_ACTIVE_CHILDREN' });

      await write('set', 'companies', 'hotel-company', { name: 'Hotel', sectorId: 'hotels' });
      await expect(write('set', 'companies', 'niche-company', { name: 'Niche', sectorId: 'hospitality' }))
        .rejects.toMatchObject({ status: 400, code: 'INVALID_RELATIONSHIP' });
    });
  });

  it('rejects opportunities whose selected stage belongs to a different sector or has a different code', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)', [workspaceA.uid]);
      await client.query('insert into crm.companies (id, workspace_id, name) values ($1, $2, $3)', ['stage-company', workspaceA.uid, 'Stage company']);
      await client.query('insert into crm.sectors (id, workspace_id) values ($1, $2), ($3, $2)', ['sector-a', workspaceA.uid, 'sector-b']);
      await client.query('insert into crm.pipeline_stages (id, workspace_id, sector_id, code) values ($1, $2, $3, $4)', ['stage-b', workspaceA.uid, 'sector-b', 'qualified']);
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'set', collection: 'opportunities', id: 'wrong-sector-opportunity',
        data: { companyId: 'stage-company', sectorId: 'sector-a', stageId: 'stage-b', stageCode: 'qualified' },
      }])).rejects.toMatchObject({ status: 400, code: 'RELATIONSHIP_MISMATCH' });
      const stored = await client.query('select id from crm.opportunities where id = $1', ['wrong-sector-opportunity']);
      expect(stored.rowCount).toBe(0);
    });
  });

  it('rejects company regions from a different country', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)', [workspaceA.uid]);
      await client.query('insert into crm.countries (id, workspace_id) values ($1, $2), ($3, $2)', ['company-country', workspaceA.uid, 'region-country']);
      await client.query(
        'insert into crm.regions (id, workspace_id, country_id, parent_id, level) values ($1, $2, $3, null, $4)',
        ['foreign-country-governorate', workspaceA.uid, 'region-country', 'governorate'],
      );
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'set', collection: 'companies', id: 'foreign-country-region-company',
        data: { name: 'Foreign country region', countryId: 'company-country', governorateId: 'foreign-country-governorate' },
      }])).rejects.toMatchObject({ status: 400, code: 'RELATIONSHIP_MISMATCH' });
    });
  });

  it('rejects an opportunity stage code that differs from its canonical stage in the same sector', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)', [workspaceA.uid]);
      await client.query('insert into crm.companies (id, workspace_id, name) values ($1, $2, $3)', ['stage-code-company', workspaceA.uid, 'Stage code company']);
      await client.query('insert into crm.sectors (id, workspace_id) values ($1, $2)', ['stage-code-sector', workspaceA.uid]);
      await client.query('insert into crm.pipeline_stages (id, workspace_id, sector_id, code) values ($1, $2, $3, $4)', ['canonical-stage', workspaceA.uid, 'stage-code-sector', 'qualified']);
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'set', collection: 'opportunities', id: 'wrong-stage-code-opportunity',
        data: { companyId: 'stage-code-company', sectorId: 'stage-code-sector', stageId: 'canonical-stage', stageCode: 'proposal' },
      }])).rejects.toMatchObject({ status: 400, code: 'RELATIONSHIP_MISMATCH' });
    });
  });

  it('accepts a valid company region chain and opportunity stage in the same sector', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)', [workspaceA.uid]);
      await client.query('insert into crm.countries (id, workspace_id) values ($1, $2)', ['country-valid', workspaceA.uid]);
      await client.query('insert into crm.sectors (id, workspace_id) values ($1, $2)', ['sector-valid', workspaceA.uid]);
      await client.query(
        'insert into crm.regions (id, workspace_id, country_id, parent_id, level) values ($1, $2, $3, null, $4), ($5, $2, $3, $1, $6), ($7, $2, $3, $5, $8)',
        ['gov-valid', workspaceA.uid, 'country-valid', 'governorate', 'city-valid', 'city', 'area-valid', 'area'],
      );
      await client.query('insert into crm.pipeline_stages (id, workspace_id, sector_id, code) values ($1, $2, $3, $4)', ['stage-valid', workspaceA.uid, 'sector-valid', 'qualified']);
      await executeWriteOps(client, workspaceA, [{
        op: 'set', collection: 'companies', id: 'valid-location-company',
        data: { name: 'Valid location', sectorId: 'sector-valid', countryId: 'country-valid', governorateId: 'gov-valid', cityId: 'city-valid', areaId: 'area-valid' },
      }]);
      await executeWriteOps(client, workspaceA, [{
        op: 'set', collection: 'opportunities', id: 'valid-stage-opportunity',
        data: { companyId: 'valid-location-company', sectorId: 'sector-valid', stageId: 'stage-valid', stageCode: 'qualified' },
      }]);
      const rows = await client.query('select id from crm.opportunities where id = $1', ['valid-stage-opportunity']);
      expect(rows.rowCount).toBe(1);
    });
  });

  it('rejects a company tag array containing an ID from another workspace', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false), ($2, $2, false)', [workspaceA.uid, workspaceB.uid]);
      await client.query('insert into crm.tags (id, workspace_id) values ($1, $2)', ['foreign-tag', workspaceB.uid]);
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'set', collection: 'companies', id: 'tagged-company', data: { name: 'Tagged company', tagIds: ['foreign-tag'] },
      }])).rejects.toMatchObject({ status: 400, code: 'INVALID_RELATIONSHIP' });
      const stored = await client.query('select id from crm.companies where id = $1', ['tagged-company']);
      expect(stored.rowCount).toBe(0);
    });
  });

  it.each(['workspaceId', 'workspace_id', 'ownerId', 'owner_id'])('rejects update attempts using %s and preserves the stored owner', async (field) => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)', [workspaceA.uid]);
      await client.query('insert into crm.companies (id, workspace_id, name) values ($1, $2, $3)', ['company-a', workspaceA.uid, 'Original A']);
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'update', collection: 'companies', id: 'company-a', data: { name: 'Tampered', [field]: workspaceB.uid },
      }])).rejects.toMatchObject({ status: 400, code: 'IMMUTABLE_OWNERSHIP_FIELD' });
      const stored = await client.query('select workspace_id, name from crm.companies where id = $1', ['company-a']);
      expect(stored.rows[0]).toEqual({ workspace_id: workspaceA.uid, name: 'Original A' });
    });
  });

  it('refuses generic writes to another user or workspace ID', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.users (id, email) values ($1, $2)', [workspaceB.uid, 'b@example.test']);
      await client.query('insert into crm.workspaces (id, owner_id, owner_email) values ($1, $1, $2)', [workspaceB.uid, 'b@example.test']);
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'update', collection: 'workspaces', id: workspaceB.uid,
        data: { ownerId: workspaceA.uid, ownerEmail: 'hijacked@example.test' },
      }])).rejects.toMatchObject({ status: 403, code: 'WORKSPACE_ACCESS_DENIED' });
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'update', collection: 'users', id: workspaceB.uid,
        data: { email: 'hijacked@example.test' },
      }])).rejects.toMatchObject({ status: 403, code: 'WORKSPACE_ACCESS_DENIED' });
      const storedWorkspace = await client.query('select owner_id, owner_email from crm.workspaces where id = $1', [workspaceB.uid]);
      const storedUser = await client.query('select email from crm.users where id = $1', [workspaceB.uid]);
      expect(storedWorkspace.rows[0]).toEqual({ owner_id: workspaceB.uid, owner_email: 'b@example.test' });
      expect(storedUser.rows[0]).toEqual({ email: 'b@example.test' });
    });
  });

  it('refuses generic deletion of ID-scoped users and workspaces', async () => {
    await withTransaction(async (client) => {
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'delete', collection: 'workspaces', id: workspaceA.uid,
      }])).rejects.toMatchObject({ status: 403, code: 'ID_SCOPED_DELETE_FORBIDDEN' });
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'delete', collection: 'users', id: workspaceA.uid,
      }])).rejects.toMatchObject({ status: 403, code: 'ID_SCOPED_DELETE_FORBIDDEN' });
      const workspace = await client.query('select id from crm.workspaces where id = $1', [workspaceA.uid]);
      const user = await client.query('select id from crm.users where id = $1', [workspaceA.uid]);
      expect(workspace.rowCount).toBe(1);
      expect(user.rowCount).toBe(1);
    });
  });

  it('does not let a demo workspace disable its server-controlled read-only flag', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, true)', [workspaceA.uid]);
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'update', collection: 'workspaces', id: workspaceA.uid,
        data: { ownerId: workspaceA.uid, isDemo: false },
      }])).rejects.toMatchObject({ status: 400, code: 'IMMUTABLE_WORKSPACE_FLAG' });
      await expect(executeWriteOps(client, workspaceA, [{
        op: 'delete', collection: 'workspaces', id: workspaceA.uid,
      }])).rejects.toMatchObject({ status: 403, code: 'ID_SCOPED_DELETE_FORBIDDEN' });
      const stored = await client.query('select is_demo from crm.workspaces where id = $1', [workspaceA.uid]);
      expect(stored.rows[0]).toEqual({ is_demo: true });
    });
  });

  it('refuses a cross-workspace set collision without changing the original row', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false), ($2, $2, false)', [workspaceA.uid, workspaceB.uid]);
      await client.query('insert into crm.companies (id, workspace_id, name) values ($1, $2, $3)', ['shared-id', workspaceA.uid, 'Owned by A']);
      await expect(executeWriteOps(client, workspaceB, [{
        op: 'set', collection: 'companies', id: 'shared-id', data: { name: 'Attempted takeover' },
      }])).rejects.toMatchObject({ status: 409, code: 'WORKSPACE_CONFLICT' });
      const stored = await client.query('select workspace_id, name from crm.companies where id = $1', ['shared-id']);
      expect(stored.rows[0]).toEqual({ workspace_id: workspaceA.uid, name: 'Owned by A' });
    });
  });

  it('still permits an upsert when the existing row belongs to the same workspace', async () => {
    await withTransaction(async (client) => {
      await client.query('insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false)', [workspaceA.uid]);
      await client.query('insert into crm.companies (id, workspace_id, name) values ($1, $2, $3)', ['same-tenant-id', workspaceA.uid, 'Before']);
      // Legacy clients echo ownerId; matching authenticated ownership is ignored, not persisted.
      await executeWriteOps(client, workspaceA, [{
        op: 'update', collection: 'companies', id: 'same-tenant-id',
        data: { name: 'Updated', ownerId: workspaceA.uid },
      }]);
      await executeWriteOps(client, workspaceA, [{
        op: 'set', collection: 'companies', id: 'same-tenant-id',
        data: { name: 'After', ownerId: workspaceA.uid },
      }]);
      const stored = await client.query('select workspace_id, name from crm.companies where id = $1', ['same-tenant-id']);
      expect(stored.rows[0]).toEqual({ workspace_id: workspaceA.uid, name: 'After' });
    });
  });



  it('enforces workspace-qualified social and channel child relationships on new writes', async () => {
    await withTransaction(async (client) => {
      await client.query(
        'insert into crm.workspaces (id, owner_id, is_demo) values ($1,$1,false), ($2,$2,false) on conflict (id) do nothing',
        [workspaceA.uid, workspaceB.uid],
      );
      await client.query(
        'insert into crm.social_accounts (id, workspace_id, platform, display_name) values ($1,$2,$3,$4), ($5,$6,$7,$8)',
        ['social-account-a', workspaceA.uid, 'facebook_page', 'A', 'social-account-b', workspaceB.uid, 'facebook_page', 'B'],
      );
      await client.query(
        'insert into crm.social_calendars (id, workspace_id, account_id, month) values ($1,$2,$3,$4), ($5,$6,$7,$8)',
        ['social-calendar-a', workspaceA.uid, 'social-account-a', '2027-01-01',
         'social-calendar-b', workspaceB.uid, 'social-account-b', '2027-01-01'],
      );
      await client.query(
        'insert into crm.channel_feeds (id, workspace_id, channel, listing_name, direction) values ($1,$2,$3,$4,$5), ($6,$7,$8,$9,$10)',
        ['channel-feed-a', workspaceA.uid, 'booking', 'A', 'in', 'channel-feed-b', workspaceB.uid, 'booking', 'B', 'in'],
      );

      await client.query('savepoint invalid_social_calendar');
      await expect(client.query(
        'insert into crm.social_calendars (id, workspace_id, account_id, month) values ($1,$2,$3,$4)',
        ['social-calendar-cross', workspaceA.uid, 'social-account-b', '2027-02-01'],
      )).rejects.toMatchObject({ code: '23503', constraint: 'social_calendars_workspace_account_fk' });
      await client.query('rollback to savepoint invalid_social_calendar');
      await client.query('release savepoint invalid_social_calendar');

      await client.query('savepoint invalid_social_post');
      await expect(client.query(
        'insert into crm.social_posts (id, workspace_id, calendar_id, account_id, caption) values ($1,$2,$3,$4,$5)',
        ['social-post-cross', workspaceA.uid, 'social-calendar-b', 'social-account-b', 'Cross workspace'],
      )).rejects.toMatchObject({ code: '23503' });
      await client.query('rollback to savepoint invalid_social_post');
      await client.query('release savepoint invalid_social_post');

      await client.query('savepoint invalid_channel_night');
      await expect(client.query(
        'insert into crm.channel_feed_nights (feed_id, workspace_id, night) values ($1,$2,$3)',
        ['channel-feed-b', workspaceA.uid, '2027-01-04'],
      )).rejects.toMatchObject({ code: '23503', constraint: 'channel_feed_nights_workspace_feed_fk' });
      await client.query('rollback to savepoint invalid_channel_night');
      await client.query('release savepoint invalid_channel_night');

      await client.query(
        'insert into crm.social_posts (id, workspace_id, calendar_id, account_id, caption) values ($1,$2,$3,$4,$5)',
        ['social-post-valid', workspaceA.uid, 'social-calendar-a', 'social-account-a', 'Same workspace'],
      );
      await client.query(
        'insert into crm.channel_feed_nights (feed_id, workspace_id, night) values ($1,$2,$3)',
        ['channel-feed-a', workspaceA.uid, '2027-01-05'],
      );
    });
  });

  it('does not count legacy foreign-workspace posts in social calendar summaries', async () => {
    const socialWorkspaceA = { ...workspaceA, uid: 'social-tenant-a' };
    const socialWorkspaceB = { ...workspaceB, uid: 'social-tenant-b' };
    await pool!.query(
      'insert into crm.workspaces (id, owner_id, is_demo) values ($1,$1,false), ($2,$2,false)',
      [socialWorkspaceA.uid, socialWorkspaceB.uid],
    );
    await pool!.query(
      'insert into crm.social_accounts (id, workspace_id, platform, display_name) values ($1,$2,$3,$4)',
      ['social-account-a', socialWorkspaceA.uid, 'facebook_page', 'Workspace A'],
    );
    await pool!.query(
      'insert into crm.social_accounts (id, workspace_id, platform, display_name) values ($1,$2,$3,$4)',
      ['social-account-b', socialWorkspaceB.uid, 'facebook_page', 'Workspace B'],
    );
    await pool!.query(
      'insert into crm.social_calendars (id, workspace_id, account_id, month, planned) values ($1,$2,$3,$4,2)',
      ['social-calendar-a', socialWorkspaceA.uid, 'social-account-a', '2027-01-01'],
    );
    await withLegacySocialCalendarRows(() => pool!.query(
      'insert into crm.social_calendars (id, workspace_id, account_id, month, planned) values ($1,$2,$3,$4,2)',
      ['social-calendar-cross-account', socialWorkspaceA.uid, 'social-account-b', '2027-02-01'],
    ));
    await withLegacySocialPostRows(() => pool!.query(
      'insert into crm.social_posts (id, workspace_id, calendar_id, account_id, caption, status) values ($1,$2,$3,$4,$5,$6), ($7,$8,$3,$4,$9,$10)',
      ['social-post-owned', socialWorkspaceA.uid, 'social-calendar-a', 'social-account-a', 'Owned post', 'approved',
       'social-post-foreign', socialWorkspaceB.uid, 'Foreign post', 'published'],
    ));

    const listed = await listCalendars(socialWorkspaceA, {});
    expect(listed.status).toBe(200);
    const calendar = (listed.body as { calendars: Array<{ id: string; approved: number; published: number }> })
      .calendars.find((row) => row.id === 'social-calendar-a');
    expect(calendar).toMatchObject({ approved: 1, published: 0 });
    expect((listed.body as { calendars: Array<{ id: string }> }).calendars.some(
      (row) => row.id === 'social-calendar-cross-account',
    )).toBe(false);
    const foreignCalendar = await getCalendar(socialWorkspaceA, { id: 'social-calendar-cross-account' });
    expect(foreignCalendar.status).toBe(404);

    const progress = await calendarProgress(socialWorkspaceA, 'social-calendar-a');
    expect(progress).toMatchObject({ planned: 2, generated: 1, finished: false });
    await pool!.query('delete from crm.workspaces where id in ($1, $2)', [socialWorkspaceA.uid, socialWorkspaceB.uid]);
  });

  it('repairs a legacy foreign-workspace channel night without importing it as owned availability', async () => {
    const feedWorkspaceA = { ...workspaceA, uid: 'feed-tenant-a' };
    const feedWorkspaceB = { ...workspaceB, uid: 'feed-tenant-b' };
    await pool!.query(
      'insert into crm.workspaces (id, owner_id, is_demo) values ($1,$1,false), ($2,$2,false)',
      [feedWorkspaceA.uid, feedWorkspaceB.uid],
    );
    await pool!.query(
      'insert into crm.channel_feeds (id, workspace_id, channel, listing_name, direction, ics_url) values ($1,$2,$3,$4,$5,$6)',
      ['channel-feed-a', feedWorkspaceA.uid, 'booking', 'Workspace A listing', 'in', 'https://calendar.example/a.ics'],
    );
    await withLegacyChannelFeedNightRows(() => pool!.query(
      'insert into crm.channel_feed_nights (feed_id, workspace_id, night, source) values ($1,$2,$3,$4)',
      ['channel-feed-a', feedWorkspaceB.uid, '2027-01-04', 'feed'],
    ));

    const calendar = [
      'BEGIN:VCALENDAR', 'VERSION:2.0',
      'BEGIN:VEVENT', 'UID:tenant-boundary-reservation',
      'DTSTART;VALUE=DATE:20270104', 'DTEND;VALUE=DATE:20270105',
      'SUMMARY:Reserved', 'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n');
    const fetcher = async () => new Response(calendar, { status: 200, headers: { 'content-type': 'text/calendar' } });
    // The fetcher is injected; the host check is bypassed explicitly for the test address.
    const result = await channelFeedSync(
      feedWorkspaceA,
      { id: 'channel-feed-a' },
      fetcher,
      new Date('2026-12-19T12:00:00.000Z'),
      async () => true,
    );
    expect(result.status).toBe(200);
    expect((result.body as { added: string[] }).added).toContain('2027-01-04');

    const stored = await pool!.query(
      'select workspace_id from crm.channel_feed_nights where feed_id = $1 and night = $2',
      ['channel-feed-a', '2027-01-04'],
    );
    expect(stored.rows).toEqual([{ workspace_id: feedWorkspaceA.uid }]);
    await pool!.query('delete from crm.workspaces where id in ($1, $2)', [feedWorkspaceA.uid, feedWorkspaceB.uid]);
  });

  it('enforces workspace-qualified campaign and job foreign keys at the database boundary', async () => {
    await withTransaction(async (client) => {
      await client.query(
        'insert into crm.workspaces (id, owner_id, is_demo) values ($1, $1, false), ($2, $2, false)',
        [workspaceA.uid, workspaceB.uid],
      );
      await client.query(
        'insert into crm.campaigns (id, workspace_id, name) values ($1, $2, $3)',
        ['qualified-campaign-b', workspaceB.uid, 'Campaign B'],
      );
      await client.query(
        'insert into crm.jobs (id, workspace_id) values ($1, $2)',
        ['qualified-job-b', workspaceB.uid],
      );
      await client.query('insert into crm.companies (id, workspace_id, name) values ($1, $2, $3)', ['qualified-company-a', workspaceA.uid, 'Company A']);
      await client.query('savepoint invalid_campaign_step');
      await expect(client.query(
        'insert into crm.campaign_steps (id, workspace_id, campaign_id, position, channel, register, body) values ($1, $2, $3, 0, $4, $5, $6)',
        ['cross-tenant-step', workspaceA.uid, 'qualified-campaign-b', 'email', 'formal', 'Hello'],
      )).rejects.toMatchObject({ code: '23503', constraint: 'campaign_steps_workspace_campaign_fk' });
      await client.query('rollback to savepoint invalid_campaign_step');
      await client.query('release savepoint invalid_campaign_step');
      await client.query('savepoint invalid_job_item');
      await expect(client.query(
        'insert into crm.job_items (id, workspace_id, job_id, company_id) values ($1, $2, $3, $4)',
        ['cross-tenant-job-item', workspaceA.uid, 'qualified-job-b', 'qualified-company-a'],
      )).rejects.toMatchObject({ code: '23503', constraint: 'job_items_workspace_job_fk' });
      await client.query('rollback to savepoint invalid_job_item');
      await client.query('release savepoint invalid_job_item');
      await client.query(
        'insert into crm.campaigns (id, workspace_id, name) values ($1, $2, $3)',
        ['qualified-campaign-a', workspaceA.uid, 'Campaign A'],
      );
      await client.query(
        'insert into crm.jobs (id, workspace_id) values ($1, $2)',
        ['qualified-job-a', workspaceA.uid],
      );
      await client.query(
        'insert into crm.campaign_steps (id, workspace_id, campaign_id, position, channel, register, body) values ($1, $2, $3, 0, $4, $5, $6)',
        ['same-tenant-step', workspaceA.uid, 'qualified-campaign-a', 'email', 'formal', 'Hello'],
      );
      await client.query(
        'insert into crm.job_items (id, workspace_id, job_id, company_id) values ($1, $2, $3, $4)',
        ['same-tenant-job-item', workspaceA.uid, 'qualified-job-a', 'qualified-company-a'],
      );
    });
  });
});
