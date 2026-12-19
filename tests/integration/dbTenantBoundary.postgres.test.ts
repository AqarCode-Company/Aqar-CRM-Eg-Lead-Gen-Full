import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool, type PoolClient } from 'pg';
import { closeDbPool, executeWriteOps, type AuthUser } from '../../api/_lib/db.js';
import { getCampaign, saveCampaign } from '../../api/_lib/campaigns.js';

const databaseUrl = process.env.TENANT_BOUNDARY_TEST_DATABASE_URL;
const enabled = Boolean(databaseUrl);
if (databaseUrl) process.env.DATABASE_URL = databaseUrl;
let pool: Pool | undefined;

const workspaceA: AuthUser = { uid: 'tenant-a', email: 'a@example.test', emailVerified: true };
const workspaceB: AuthUser = { uid: 'tenant-b', email: 'b@example.test', emailVerified: true };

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
      'create table crm.companies (id text primary key, workspace_id text not null references crm.workspaces(id), name text not null, name_ar text, tag_ids text[] not null default \'{}\', is_deleted boolean not null default false);' +
      'create table crm.campaigns (id text primary key, workspace_id text not null references crm.workspaces(id), name text not null, status text not null default \'draft\', icp jsonb not null default \'{}\'::jsonb, settings jsonb not null default \'{}\'::jsonb, country_code text, timezone text not null default \'Africa/Cairo\', goal text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());' +
      'create table crm.campaign_steps (id text primary key, workspace_id text not null references crm.workspaces(id), campaign_id text not null references crm.campaigns(id), position integer not null, channel text not null, register text not null, subject text, body text not null, wait_days integer not null default 3, created_at timestamptz not null default now());' +
      'create table crm.campaign_targets (id text primary key, workspace_id text not null references crm.workspaces(id), campaign_id text not null references crm.campaigns(id), company_id text not null references crm.companies(id), contact_id text, channel text not null, address text, domain text, tier text not null, score integer not null default 0, reasons jsonb not null default \'[]\'::jsonb, status text not null default \'queued\', created_at timestamptz not null default now(), unique (campaign_id, company_id, channel));' +
      'create table crm.sectors (id text primary key, workspace_id text not null references crm.workspaces(id));' +
      'create table crm.countries (id text primary key, workspace_id text not null references crm.workspaces(id));' +
      'create table crm.regions (id text primary key, workspace_id text not null references crm.workspaces(id), country_id text, parent_id text);' +
      'create table crm.sources (id text primary key, workspace_id text not null references crm.workspaces(id));' +
      'create table crm.import_batches (id text primary key, workspace_id text not null references crm.workspaces(id));' +
      'create table crm.tags (id text primary key, workspace_id text not null references crm.workspaces(id));' +
      'create table crm.pipeline_stages (id text primary key, workspace_id text not null references crm.workspaces(id), sector_id text);' +
      'create table crm.contacts (id text primary key, workspace_id text not null references crm.workspaces(id), company_id text not null, is_deleted boolean not null default false);' +
      'create table crm.opportunities (id text primary key, workspace_id text not null references crm.workspaces(id), company_id text not null, is_deleted boolean not null default false);' +
      'create table crm.activities (id text primary key, workspace_id text not null references crm.workspaces(id), company_id text not null, contact_id text, opportunity_id text, is_deleted boolean not null default false);' +
      'create table crm.attachments (id text primary key, workspace_id text not null references crm.workspaces(id), company_id text not null, opportunity_id text, file_name text not null);',
    );
  });

  afterAll(async () => {
    await closeDbPool();
    if (pool) {
      await pool.query('drop schema if exists crm cascade');
      await pool.end();
      pool = undefined;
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
      'insert into crm.companies (id, workspace_id, name, name_ar, is_deleted) values ($1, $2, $3, $4, false)',
      ['foreign-company-detail', foreignOwner.uid, 'Private foreign company', 'اسم شركة خاص'],
    );
    await pool.query(
      'insert into crm.campaigns (id, workspace_id, name) values ($1, $2, $3)',
      ['campaign-a-detail', campaignOwner.uid, 'Workspace A campaign'],
    );
    await pool.query(
      'insert into crm.campaign_targets (id, workspace_id, campaign_id, company_id, channel, tier) values ($1, $2, $3, $4, $5, $6)',
      ['corrupt-target', campaignOwner.uid, 'campaign-a-detail', 'foreign-company-detail', 'email', 'A'],
    );
    await pool.query(
      'insert into crm.campaign_steps (id, workspace_id, campaign_id, position, channel, register, body) values ($1, $2, $3, 0, $4, $5, $6)',
      ['foreign-step', foreignOwner.uid, 'campaign-a-detail', 'email', 'formal', 'must not be returned'],
    );

    const result = await getCampaign(campaignOwner, { id: 'campaign-a-detail' });
    expect(result.status).toBe(200);
    const body = result.body as { targets: Array<Record<string, unknown>>; steps: unknown[] };
    expect(body.targets).toHaveLength(1);
    expect(body.targets[0]).toMatchObject({ company_id: null, name_ar: null });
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

  it.each(['workspaceId', 'workspace_id'])('rejects update attempts using %s and preserves the stored owner', async (field) => {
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
      await executeWriteOps(client, workspaceA, [{
        op: 'set', collection: 'companies', id: 'same-tenant-id', data: { name: 'After' },
      }]);
      const stored = await client.query('select workspace_id, name from crm.companies where id = $1', ['same-tenant-id']);
      expect(stored.rows[0]).toEqual({ workspace_id: workspaceA.uid, name: 'After' });
    });
  });
});