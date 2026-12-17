import { afterEach, describe, expect, it } from 'vitest';
import { handleMetaOauth } from './socialWebhooks';
import { completeOAuth, signOAuthState } from './socialAccounts';

/**
 * The OAuth return route is a person in a browser, not a caller reading JSON. A refusal has to land
 * back inside the app with its code, where the screen can say it in Arabic; only a missing APP_URL
 * leaves it as JSON, because then there is nowhere to send him.
 */
describe('the Meta OAuth return route', () => {
  const KEYS = ['APP_URL', 'META_APP_SECRET', 'ASSISTANT_ENCRYPTION_KEY'] as const;
  const saved: Record<string, string | undefined> = {};

  const keep = () => {
    for (const key of KEYS) saved[key] = process.env[key];
  };
  const restore = () => {
    for (const key of KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  };
  keep();
  afterEach(restore);

  it('sends a cancelled grant back into the app with its own code', async () => {
    process.env.APP_URL = 'https://aqar-crm-pink.vercel.app';
    const result = await handleMetaOauth({ error: 'access_denied', error_description: 'Permissions error' });
    expect(result.status).toBe(400);
    expect(result.redirectTo).toBe('https://aqar-crm-pink.vercel.app/social?oauth_error=oauth_cancelled');
  });

  it('sends a refusal Meta reported another way back as meta_error', async () => {
    process.env.APP_URL = 'https://aqar-crm-pink.vercel.app';
    const result = await handleMetaOauth({ error: 'invalid_scopes', error_description: 'Invalid Scopes: pages_manage_posts' });
    expect(result.redirectTo).toBe('https://aqar-crm-pink.vercel.app/social?oauth_error=meta_error');
    expect((result.body as { code: string }).code).toBe('meta_error');
  });

  it('sends a return with no code back with its own code', async () => {
    process.env.APP_URL = 'https://example.test/';
    const result = await handleMetaOauth({});
    expect(result.redirectTo).toBe('https://example.test/social?oauth_error=missing');
  });

  it('sends a forged state back with bad_state', async () => {
    process.env.APP_URL = 'https://example.test';
    process.env.META_APP_SECRET = 'secret';
    const result = await handleMetaOauth({ code: 'code', state: 'forged' });
    expect(result.redirectTo).toBe('https://example.test/social?oauth_error=bad_state');
  });

  it('keeps answering JSON when APP_URL is not set, rather than guessing a return address', async () => {
    delete process.env.APP_URL;
    const result = await handleMetaOauth({ error: 'access_denied' });
    expect(result.redirectTo).toBeUndefined();
    expect(result.status).toBe(400);
  });

  it('refuses before calling Meta when the encryption key is missing', async () => {
    process.env.META_APP_SECRET = 'secret';
    delete process.env.ASSISTANT_ENCRYPTION_KEY;
    const state = signOAuthState('workspace-1', 'account-1');
    expect(state).toBeTruthy();
    const result = await completeOAuth(state as string, 'code-1');
    expect(result.status).toBe(409);
    expect((result.body as { code: string }).code).toBe('no_encryption_key');
  });
});
