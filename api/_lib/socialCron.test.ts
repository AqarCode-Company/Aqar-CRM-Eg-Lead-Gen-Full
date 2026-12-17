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
    const result = await handleSocialCron({ query: {}, headers: {} });
    expect(result.status).toBe(503);
  });

  it('refuses a request with no secret, and one with the wrong secret', async () => {
    process.env.CRON_SECRET = 'the-secret';
    expect((await handleSocialCron({ query: {}, headers: {} })).status).toBe(401);
    expect(
      (await handleSocialCron({ query: {}, headers: { authorization: 'Bearer guess' } })).status,
    ).toBe(401);
  });

  it('accepts the bearer token Vercel sends, and the query form an outside scheduler can use', async () => {
    process.env.CRON_SECRET = 'the-secret';
    // A correct secret gets past the guard; what it returns then depends on the database, which is
    // not part of this test, so the guard is read from the status rather than the body.
    const viaHeader = await handleSocialCron({ query: {}, headers: { authorization: 'Bearer the-secret' } }).catch(
      (err: unknown) => ({ status: 0, body: String(err) }),
    );
    expect(viaHeader.status).not.toBe(401);
    expect(viaHeader.status).not.toBe(503);
    const viaQuery = await handleSocialCron({ query: { secret: 'the-secret' }, headers: {} }).catch((err: unknown) => ({
      status: 0,
      body: String(err),
    }));
    expect(viaQuery.status).not.toBe(401);
  });
});
