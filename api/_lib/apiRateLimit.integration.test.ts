import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { closeDbPool, consumeApiRateLimit } from './db';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

let setupPool: Pool | undefined;
const testPrefix = `api-rate-limit-test-${Date.now()}`;

integration('shared PostgreSQL API rate limiter', () => {
  beforeAll(async () => {
    // The production helper reads DATABASE_URL lazily; point it at the disposable CI database.
    process.env.DATABASE_URL = databaseUrl!;
    setupPool = new Pool({ connectionString: databaseUrl, max: 1 });
    await setupPool.query('create schema if not exists crm');
    await setupPool.query(`
      create table if not exists crm.api_rate_limits (
        workspace_id text not null,
        action text not null check (action in ('email-send', 'sheets-fetch', 'channel-feed-read', 'website-check', 'web-search-run', 'channel-feed-sync', 'comms-ingest', 'comms-results', 'comms-log', 'assistant-provider-test', 'assistant-provider-retest', 'assistant-provider-probe', 'assistant-provider-models', 'assistant-enrich-company')),
        window_started_at timestamptz not null,
        request_count integer not null check (request_count >= 0),
        updated_at timestamptz not null default now(),
        primary key (workspace_id, action)
      )
    `);
    // The rate-limit rows reference a real workspace (migration 0031), so the test tenants must
    // exist before any counter is written.
    await setupPool.query(
      `insert into crm.workspaces (id, owner_id) values ($1, $1), ($2, $2) on conflict (id) do nothing`,
      [`${testPrefix}fixed-window`, `${testPrefix}concurrent`],
    );
  });

  afterAll(async () => {
    await setupPool?.query('delete from crm.api_rate_limits where workspace_id like $1', [`${testPrefix}%`]);
    await setupPool?.query('delete from crm.workspaces where id like $1', [`${testPrefix}%`]);
    await closeDbPool();
    await setupPool?.end();
  });

  it('allows only the configured number of requests in a fixed window', async () => {
    const workspaceId = `${testPrefix}fixed-window`;

    expect(await consumeApiRateLimit(workspaceId, 'email-send', 2, 600)).toBe(true);
    expect(await consumeApiRateLimit(workspaceId, 'email-send', 2, 600)).toBe(true);
    expect(await consumeApiRateLimit(workspaceId, 'email-send', 2, 600)).toBe(false);
  });

  it('accepts and atomically enforces the channel feed action vocabulary', async () => {
    const workspaceId = `${testPrefix}fixed-window`;

    expect(await consumeApiRateLimit(workspaceId, 'channel-feed-read', 2, 600)).toBe(true);
    expect(await consumeApiRateLimit(workspaceId, 'channel-feed-read', 2, 600)).toBe(true);
    expect(await consumeApiRateLimit(workspaceId, 'channel-feed-read', 2, 600)).toBe(false);
  });

  it('accepts and enforces the website-check action vocabulary', async () => {
    const workspaceId = `${testPrefix}fixed-window`;

    expect(await consumeApiRateLimit(workspaceId, 'website-check', 1, 600)).toBe(true);
    expect(await consumeApiRateLimit(workspaceId, 'website-check', 1, 600)).toBe(false);
  });

  it('accepts and enforces the provider-backed web-search action vocabulary', async () => {
    const workspaceId = `${testPrefix}fixed-window`;

    expect(await consumeApiRateLimit(workspaceId, 'web-search-run', 1, 600)).toBe(true);
    expect(await consumeApiRateLimit(workspaceId, 'web-search-run', 1, 600)).toBe(false);
  });

  it('accepts and enforces remote sync and communications write actions', async () => {
    const workspaceId = `${testPrefix}fixed-window`;
    const actions = ['channel-feed-sync', 'comms-ingest', 'comms-results', 'comms-log'] as const;

    for (const action of actions) {
      expect(await consumeApiRateLimit(workspaceId, action, 1, 600)).toBe(true);
      expect(await consumeApiRateLimit(workspaceId, action, 1, 600)).toBe(false);
    }
  });

  it('accepts and enforces assistant provider and enrichment action limits', async () => {
    const workspaceId = `${testPrefix}fixed-window`;
    const actions = [
      'assistant-provider-test',
      'assistant-provider-retest',
      'assistant-provider-probe',
      'assistant-provider-models',
      'assistant-enrich-company',
    ] as const;

    for (const action of actions) {
      expect(await consumeApiRateLimit(workspaceId, action, 1, 600)).toBe(true);
      expect(await consumeApiRateLimit(workspaceId, action, 1, 600)).toBe(false);
    }
  });

  it('enforces the limit atomically under concurrent requests', async () => {
    const workspaceId = `${testPrefix}concurrent`;
    const decisions = await Promise.all(
      Array.from({ length: 20 }, () => consumeApiRateLimit(workspaceId, 'sheets-fetch', 5, 600)),
    );

    expect(decisions.filter(Boolean)).toHaveLength(5);
    expect(decisions.filter((allowed) => !allowed)).toHaveLength(15);
  });
});
