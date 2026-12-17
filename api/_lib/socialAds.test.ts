import { describe, expect, it } from 'vitest';
import { syncAds } from './socialInbox';

/**
 * Ads are read-only and off until the ads work starts. Until then the route must say so, not hand
 * the owner a Meta permission error he cannot act on.
 */
describe('the ads read', () => {
  it('refuses with a code the screen can explain while no ads scope is requested', async () => {
    const result = await syncAds(
      { uid: 'workspace-1' } as never,
      { accountId: 'account-1', adAccountId: 'act_1', month: '2026-12' },
      (() => {
        throw new Error('Meta must not be called while ads are off');
      }) as unknown as typeof fetch,
    );
    expect(result.status).toBe(409);
    expect((result.body as { code: string }).code).toBe('ads_not_enabled');
  });

  it('still asks for the fields it needs first', async () => {
    const result = await syncAds({ uid: 'workspace-1' } as never, { accountId: 'account-1' });
    expect(result.status).toBe(400);
    expect((result.body as { code: string }).code).toBe('bad_request');
  });
});
