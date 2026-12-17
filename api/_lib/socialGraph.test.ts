import { describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import {
  campaignInsights,
  createInstagramContainer,
  exchangeCodeForToken,
  listComments,
  listManagedPages,
  oauthDialogUrl,
  pageInsights,
  publishInstagramContainer,
  publishPagePhoto,
  publishPagePost,
  replyToComment,
  sendInstagramMessage,
  verifyWebhookSignature,
} from './socialGraph';
import { missingForPublish } from './socialPublish';

/**
 * The Graph calls are tested on their shape: the endpoint, the method, the token header and the
 * body Meta documents. A wrong path here is a 400 in production, discovered by the client, so the
 * shape is worth pinning down.
 */
function recorder(payload: unknown = { id: '123' }) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetcher = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { calls, fetcher };
}

describe('the Graph API shape', () => {
  it('publishes a page post to the feed with the page token', async () => {
    const { calls, fetcher } = recorder();
    await publishPagePost('page-1', 'token-1', { message: 'أهلاً' }, fetcher);
    expect(calls[0].url).toMatch(/\/v\d+\.\d+\/page-1\/feed$/);
    expect(calls[0].init.method).toBe('POST');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer token-1');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ message: 'أهلاً' });
  });

  it('publishes a photo by URL, because Meta fetches the file itself', async () => {
    const { calls, fetcher } = recorder();
    await publishPagePhoto('page-1', 't', { url: 'https://cdn.example/a.jpg', caption: 'نص' }, fetcher);
    expect(calls[0].url).toMatch(/\/page-1\/photos$/);
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ url: 'https://cdn.example/a.jpg', caption: 'نص' });
  });

  it('publishes Instagram in two steps: a container, then the container', async () => {
    const { calls, fetcher } = recorder();
    await createInstagramContainer('ig-1', 't', { imageUrl: 'https://cdn.example/a.jpg', caption: 'نص' }, fetcher);
    await publishInstagramContainer('ig-1', 't', 'container-1', fetcher);
    expect(calls[0].url).toMatch(/\/ig-1\/media$/);
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ caption: 'نص', image_url: 'https://cdn.example/a.jpg' });
    expect(calls[1].url).toMatch(/\/ig-1\/media_publish$/);
    expect(JSON.parse(String(calls[1].init.body))).toEqual({ creation_id: 'container-1' });
  });

  it('answers a Facebook comment on the comment, and an Instagram one on its replies edge', async () => {
    const { calls, fetcher } = recorder();
    await replyToComment('c-1', 't', 'أهلاً', 'facebook', fetcher);
    await replyToComment('c-2', 't', 'أهلاً', 'instagram', fetcher);
    expect(calls[0].url).toMatch(/\/c-1\/comments$/);
    expect(calls[1].url).toMatch(/\/c-2\/replies$/);
  });

  it('sends a direct message to the Instagram-scoped id, through the page', async () => {
    const { calls, fetcher } = recorder({ message_id: 'm-1' });
    const result = await sendInstagramMessage('page-1', 't', 'igsid-9', 'أهلاً', fetcher);
    expect(calls[0].url).toMatch(/\/page-1\/messages$/);
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ recipient: { id: 'igsid-9' }, message: { text: 'أهلاً' } });
    expect(result.data?.message_id).toBe('m-1');
  });

  it('reads comments and insights as GETs with the fields it needs', async () => {
    const { calls, fetcher } = recorder({ data: [] });
    await listComments('post-1', 't', fetcher);
    await pageInsights('page-1', 't', '2026-12-01', '2026-12-31', fetcher);
    expect(calls[0].url).toContain('/post-1/comments?');
    expect(calls[0].url).toContain('fields=id%2Cmessage%2Cfrom');
    expect(calls[1].url).toContain('metric=page_impressions%2Cpage_engaged_users%2Cpage_follows');
    expect(calls[1].init.method).toBe('GET');
  });

  it('reads ads at campaign level for a period, on the act_ account', async () => {
    const { calls, fetcher } = recorder({ data: [] });
    await campaignInsights('12345', 't', { since: '2026-12-01', until: '2026-12-31' }, fetcher);
    expect(calls[0].url).toContain('/act_12345/insights?');
    expect(calls[0].url).toContain('level=campaign');
  });

  it('lists the pages a login administers with their own tokens', async () => {
    const { calls, fetcher } = recorder({ data: [] });
    await listManagedPages('user-token', fetcher);
    expect(calls[0].url).toContain('/me/accounts?');
    expect(calls[0].url).toContain('access_token');
  });

  it('trades a code and then a short token for a long-lived one', async () => {
    const { calls, fetcher } = recorder({ access_token: 'long' });
    await exchangeCodeForToken('app', 'secret', 'https://app.example/api/social/oauth', 'code-1', fetcher);
    expect(calls[0].url).toContain('/oauth/access_token?');
    expect(calls[0].url).toContain('code=code-1');
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer app|secret');
  });

  it('sends the owner to the dialog with the exact scopes the service uses', () => {
    const url = oauthDialogUrl({
      appId: 'app',
      redirectUri: 'https://app.example/api/social/oauth',
      state: 'st',
      scopes: ['pages_manage_posts', 'instagram_content_publish'],
    });
    expect(url).toContain('facebook.com');
    expect(url).toContain('scope=pages_manage_posts%2Cinstagram_content_publish');
    expect(url).toContain('state=st');
  });

  it('uses the Business login configuration instead of a scope list when one is set', () => {
    // Meta reads config_id and scope as alternatives. Sending a scope list to an app configured with a
    // Facebook Login for Business configuration is the mismatch the review found.
    const url = oauthDialogUrl({
      appId: 'app',
      redirectUri: 'https://app.example/api/social/oauth',
      state: 'st',
      scopes: ['pages_manage_posts'],
      configId: '1234567890',
    });
    expect(url).toContain('config_id=1234567890');
    expect(url).not.toContain('scope=');
  });
});

describe('the webhook signature', () => {
  const secret = 'app-secret';
  const body = JSON.stringify({ object: 'page', entry: [] });

  it('accepts a body Meta signed', async () => {
    const signature = `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
    await expect(verifyWebhookSignature(body, signature, secret)).resolves.toBe(true);
  });

  it('refuses a body that was changed after signing', async () => {
    const signature = `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
    await expect(verifyWebhookSignature(`${body} `, signature, secret)).resolves.toBe(false);
  });

  it('refuses a missing signature, another secret, and a wrong shape', async () => {
    const signature = `sha256=${createHmac('sha256', 'other').update(body).digest('hex')}`;
    await expect(verifyWebhookSignature(body, undefined, secret)).resolves.toBe(false);
    await expect(verifyWebhookSignature(body, signature, secret)).resolves.toBe(false);
    await expect(verifyWebhookSignature(body, 'sha1=abc', secret)).resolves.toBe(false);
  });
});

describe('what a format needs before it goes out', () => {
  it('refuses a post with no words', () => {
    expect(missingForPublish({ format: 'image', mediaUrl: 'https://a/b.jpg', caption: '  ', platform: 'facebook_page' })).toContain('words');
  });

  it('refuses an image with no file', () => {
    expect(missingForPublish({ format: 'image', mediaUrl: null, caption: 'نص', platform: 'facebook_page' })).toContain('file URL');
  });

  it('refuses a carousel with one picture', () => {
    expect(
      missingForPublish({ format: 'carousel', mediaUrl: 'https://a/b.jpg', caption: 'نص', platform: 'instagram_business' }),
    ).toContain('two pictures');
  });

  it('accepts a text post on a page and refuses it on Instagram', () => {
    expect(missingForPublish({ format: 'text', mediaUrl: null, caption: 'نص', platform: 'facebook_page' })).toBeNull();
    expect(missingForPublish({ format: 'text', mediaUrl: null, caption: 'نص', platform: 'instagram_business' })).toContain(
      'text-only',
    );
  });

  it('refuses a reel whose URL is not a video', () => {
    expect(
      missingForPublish({ format: 'reel', mediaUrl: 'https://a/b.jpg', caption: 'نص', platform: 'instagram_business' }),
    ).toContain('video file');
  });
});
