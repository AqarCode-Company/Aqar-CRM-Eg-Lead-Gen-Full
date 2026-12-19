import { describe, expect, it } from 'vitest';
import { handleSocialCron } from './socialCron';

/**
 * The timer is the one publish path with no user behind it, so the test is about who is refused:
 * no secret configured, a wrong secret, no secret at all. The publish itself is covered by the
 * Graph tests and by the publish rules; nothing here touches a database.
 */
describe('the cron route', () => {
  it('refuses everything when no secret is configured', async () => {
    delete process.env.CRON_SECRET;
    const result = await handleSocialCron({ headers: {} });
    expect(result.status).toBe(503);
  });

  it('refuses a request with no secret, and one with the wrong secret', async () => {
    process.env.CRON_SECRET = 'the-secret';
    expect((await handleSocialCron({ query: {}, headers: {} })).status).toBe(401);
    expect(
      (await handleSocialCron({ headers: { authorization: 'Bearer guess' } })).status,
    ).toBe(401);
  });

  it('accepts the Authorization bearer header used by Vercel cron', async () => {
    process.env.CRON_SECRET = 'the-secret';
    // A correct secret gets past the guard; the publish result depends on the database.
    const viaHeader = await handleSocialCron({ headers: { authorization: 'Bearer the-secret' } }).catch(
      (err: unknown) => ({ status: 0, body: String(err) }),
    );
    expect(viaHeader.status).not.toBe(401);
    expect(viaHeader.status).not.toBe(503);
  });

  it('rejects query-string credentials even when the secret is correct', async () => {
    process.env.CRON_SECRET = 'the-secret';
    // Unknown query parameters are not part of the authentication contract.
    const result = await handleSocialCron({
      headers: {},
      query: { secret: 'the-secret' },
    } as unknown as Parameters<typeof handleSocialCron>[0]);
    expect(result.status).toBe(401);
  });

  it('accepts the canonical Authorization header casing', async () => {
    process.env.CRON_SECRET = 'the-secret';
    const result = await handleSocialCron({ headers: { Authorization: 'Bearer the-secret' } }).catch(
      (err: unknown) => ({ status: 0, body: String(err) }),
    );
    expect(result.status).not.toBe(401);
    expect(result.status).not.toBe(503);
  });
});
