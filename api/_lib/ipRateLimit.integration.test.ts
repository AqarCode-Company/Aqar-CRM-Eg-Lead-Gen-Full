import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { closeDbPool } from './db.js';
import { consumeIpRateLimit } from './ipRateLimit.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);
const testSecret = 'ip-rate-limit-integration-secret';
const ipFixed = '192.0.2.81';
const ipConcurrent = '192.0.2.82';
const hashIp = (ip: string) => createHmac('sha256', testSecret).update(ip).digest('hex');

integration('shared PostgreSQL IP ingress rate limiter', () => {
  let setupPool: Pool | undefined;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl!;
    process.env.API_RATE_LIMIT_SECRET = testSecret;
    setupPool = new Pool({ connectionString: databaseUrl, max: 1 });
    await setupPool.query('select 1 from crm.api_ingress_rate_limits limit 0');
    await setupPool.query(
      'delete from crm.api_ingress_rate_limits where ip_hash = any($1::text[])',
      [[hashIp(ipFixed), hashIp(ipConcurrent)]],
    );
  });

  afterAll(async () => {
    await setupPool?.query(
      'delete from crm.api_ingress_rate_limits where ip_hash = any($1::text[])',
      [[hashIp(ipFixed), hashIp(ipConcurrent)]],
    );
    await closeDbPool();
    await setupPool?.end();
    delete process.env.API_RATE_LIMIT_SECRET;
  });

  it('enforces a shared fixed-window threshold for one client IP', async () => {
    const req = { headers: { 'x-vercel-forwarded-for': ipFixed }, socket: { remoteAddress: '127.0.0.1' } } as never;

    expect(await consumeIpRateLimit(req, 'api-db', 2, 60)).toBe(true);
    expect(await consumeIpRateLimit(req, 'api-db', 2, 60)).toBe(true);
    expect(await consumeIpRateLimit(req, 'api-db', 2, 60)).toBe(false);
  });

  it('isolates clients and enforces the threshold atomically under concurrency', async () => {
    const req = { headers: { 'cf-connecting-ip': ipConcurrent }, socket: { remoteAddress: '127.0.0.1' } } as never;
    const decisions = await Promise.all(
      Array.from({ length: 20 }, () => consumeIpRateLimit(req, 'api-social-oauth', 5, 60)),
    );

    expect(decisions.filter(Boolean)).toHaveLength(5);
    expect(decisions.filter((allowed) => !allowed)).toHaveLength(15);
  });
});
