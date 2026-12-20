import { describe, expect, it } from 'vitest';
import { syncAds } from './socialInbox.js';

const user = { uid: 'workspace-a', email: 'a@example.invalid', emailVerified: true };

describe('syncAds input validation', () => {
  it('refuses an ad account that could alter the Graph path, before any provider call', async () => {
    let calls = 0;
    const fetcher: typeof fetch = async () => {
      calls += 1;
      return new Response('{}');
    };
    const result = await syncAds(user, { accountId: 'acct', adAccountId: '../me', month: '2026-01' }, fetcher);
    expect(result.status).toBe(400);
    expect(calls).toBe(0);
  });

  it('accepts the bare and act_ numeric forms (ads are disabled in this build)', async () => {
    for (const adAccountId of ['1234567890', 'act_1234567890']) {
      const result = await syncAds(user, { accountId: 'acct', adAccountId, month: '2026-01' });
      expect(result.status).toBe(409);
    }
  });

  it('requires an account, an ad account and a month', async () => {
    expect((await syncAds(user, { adAccountId: '123', month: '2026-01' })).status).toBe(400);
    expect((await syncAds(user, { accountId: 'acct', month: '2026-01' })).status).toBe(400);
    expect((await syncAds(user, { accountId: 'acct', adAccountId: '123', month: 'x' })).status).toBe(400);
  });
});
