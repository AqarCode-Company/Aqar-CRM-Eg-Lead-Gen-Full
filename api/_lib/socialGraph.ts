/**
 * The Graph API, as it is actually shaped.
 *
 * Written against the endpoints Meta documents for publishing to a Page and to an Instagram
 * professional account, for reading comments and answering them, for reading and answering direct
 * messages, and for reading insights and ads. The version is pinned in one place
 * (META_GRAPH_VERSION, default v27.0) so a version bump is one environment change.
 *
 * Two things this module refuses to do:
 *   - it never sends a request without a token, and it never falls back to a shared app token for a
 *     page it does not administer;
 *   - it never writes to an ad account. Ads are read with the Ads Insights endpoint only.
 *
 * Nothing here decides whether a post may go out. That is the service's job, and it is the owner's
 * approval, not this file's.
 */

export const DEFAULT_GRAPH_VERSION = 'v27.0';

const GRAPH_VERSION = /^v\d{1,3}\.\d{1,3}$/;

/**
 * The version is pinned by the environment, but only a version-shaped value may reach the address:
 * anything else falls back to the default rather than being pasted into the path.
 */
export function graphBase(version = process.env.META_GRAPH_VERSION || DEFAULT_GRAPH_VERSION): string {
  const resolved = GRAPH_VERSION.test(version) ? version : DEFAULT_GRAPH_VERSION;
  return `https://graph.facebook.com/${resolved}`;
}

export interface GraphReply<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
  /** Meta's own error code, when it sent one. Kept so a refusal can be explained precisely. */
  code?: number;
}

interface GraphErrorBody {
  error?: { message?: string; code?: number; type?: string; error_subcode?: number };
}

async function call<T>(
  path: string,
  init: { method: 'GET' | 'POST'; token: string; params?: Record<string, string>; body?: unknown; version?: string },
  fetcher: typeof fetch = fetch,
): Promise<GraphReply<T>> {
  // Every segment is encoded, so a page, comment or post id cannot add a path segment or a query.
  const segments = path.split('/').filter(Boolean).map((segment) => encodeURIComponent(segment));
  const url = new URL(`${graphBase(init.version)}/${segments.join('/')}`);
  for (const [key, value] of Object.entries(init.params ?? {})) url.searchParams.set(key, value);
  let response: Response;
  try {
    response = await fetcher(url.toString(), {
      method: init.method,
      headers: {
        Authorization: `Bearer ${init.token}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
    });
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : 'The request did not go out.' };
  }
  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const body = (payload ?? {}) as GraphErrorBody;
    return {
      ok: false,
      status: response.status,
      error: body.error?.message ?? `Graph API ${response.status}`,
      code: body.error?.code,
    };
  }
  return { ok: true, status: response.status, data: (payload ?? {}) as T };
}

/** A page post, as the feed endpoint answers it. */
export function publishPagePost(
  pageId: string,
  token: string,
  input: { message: string; link?: string | null },
  fetcher: typeof fetch = fetch,
) {
  return call<{ id: string }>(`${pageId}/feed`, {
    method: 'POST',
    token,
    body: { message: input.message, ...(input.link ? { link: input.link } : {}) },
  }, fetcher);
}

/**
 * A Page post that carries pictures. Meta's own route is: upload each photo unpublished, then post
 * to the feed naming the uploaded ids in attached_media.
 */
export function uploadUnpublishedPagePhoto(
  pageId: string,
  token: string,
  url: string,
  fetcher: typeof fetch = fetch,
) {
  return call<{ id: string }>(`${pageId}/photos`, { method: 'POST', token, body: { url, published: false } }, fetcher);
}

export function publishPagePostWithMedia(
  pageId: string,
  token: string,
  input: { message: string; mediaIds: string[] },
  fetcher: typeof fetch = fetch,
) {
  return call<{ id: string }>(`${pageId}/feed`, {
    method: 'POST',
    token,
    body: {
      message: input.message,
      attached_media: input.mediaIds.map((id) => ({ media_fbid: id })),
    },
  }, fetcher);
}

/** A video on a Page, by URL. Meta fetches the file itself. */
export function publishPageVideo(
  pageId: string,
  token: string,
  input: { fileUrl: string; description: string },
  fetcher: typeof fetch = fetch,
) {
  return call<{ id: string }>(`${pageId}/videos`, {
    method: 'POST',
    token,
    body: { file_url: input.fileUrl, description: input.description },
  }, fetcher);
}

/** A photo post: Meta fetches the picture from the public URL, so the URL must be reachable. */
export function publishPagePhoto(
  pageId: string,
  token: string,
  input: { url: string; caption: string },
  fetcher: typeof fetch = fetch,
) {
  return call<{ id: string; post_id?: string }>(`${pageId}/photos`, {
    method: 'POST',
    token,
    body: { url: input.url, caption: input.caption },
  }, fetcher);
}

/**
 * Instagram publishes in two steps: a container is created from a public media URL, then the
 * container is published. The container id is what the second call needs, so both live here.
 */
export function createInstagramContainer(
  igUserId: string,
  token: string,
  input: {
    imageUrl?: string | null;
    videoUrl?: string | null;
    caption: string;
    mediaType?: 'REELS' | 'STORIES' | 'CAROUSEL' | null;
    isCarouselItem?: boolean;
    children?: string[] | null;
  },
  fetcher: typeof fetch = fetch,
) {
  const body: Record<string, unknown> = { caption: input.caption };
  if (input.imageUrl) body.image_url = input.imageUrl;
  if (input.videoUrl) body.video_url = input.videoUrl;
  if (input.mediaType) body.media_type = input.mediaType;
  if (input.isCarouselItem) body.is_carousel_item = true;
  if (input.children && input.children.length > 1) body.children = input.children;
  return call<{ id: string }>(`${igUserId}/media`, { method: 'POST', token, body }, fetcher);
}

export function publishInstagramContainer(
  igUserId: string,
  token: string,
  creationId: string,
  fetcher: typeof fetch = fetch,
) {
  return call<{ id: string }>(`${igUserId}/media_publish`, {
    method: 'POST',
    token,
    body: { creation_id: creationId },
  }, fetcher);
}

/** How much of the 100-per-24h publishing allowance this account has used. */
export function instagramPublishingLimit(igUserId: string, token: string, fetcher: typeof fetch = fetch) {
  return call<{ data?: Array<{ quota_usage?: number; config?: { quota_total?: number } }> }>(
    `${igUserId}/content_publishing_limit`,
    { method: 'GET', token, params: { fields: 'quota_usage,config' } },
    fetcher,
  );
}

/** Comments on a page post or on an Instagram media object, newest first. */
export function listComments(
  objectId: string,
  token: string,
  fetcher: typeof fetch = fetch,
) {
  return call<{ data?: Array<{ id: string; message?: string; text?: string; from?: { name?: string; id?: string }; timestamp?: string; permalink_url?: string }> }>(
    `${objectId}/comments`,
    { method: 'GET', token, params: { fields: 'id,message,from,timestamp,permalink_url', limit: '50' } },
    fetcher,
  );
}

/**
 * Answering a comment. A Facebook page comment is answered by posting to the comment itself; an
 * Instagram comment is answered on its replies edge. Same idea, two edges, so the caller says which.
 */
export function replyToComment(
  commentId: string,
  token: string,
  message: string,
  kind: 'facebook' | 'instagram',
  fetcher: typeof fetch = fetch,
) {
  const edge = kind === 'instagram' ? 'replies' : 'comments';
  return call<{ id: string }>(`${commentId}/${edge}`, { method: 'POST', token, body: { message } }, fetcher);
}

/**
 * The Instagram Direct inbox, through the Page that owns the account: conversations, then the
 * messages in each. The sender's Instagram-scoped id is what a reply is addressed to.
 */
export function listConversations(pageId: string, token: string, fetcher: typeof fetch = fetch) {
  return call<{ data?: Array<{ id: string; updated_time?: string; participants?: { data?: Array<{ id?: string; name?: string; username?: string }> }; messages?: { data?: Array<{ id: string; message?: string; from?: { id?: string; name?: string; username?: string }; created_time?: string }> } }> }>(
    `${pageId}/conversations`,
    { method: 'GET', token, params: { platform: 'instagram', fields: 'id,updated_time,participants,messages.limit(10){id,message,from,created_time}' } },
    fetcher,
  );
}

/** A direct message, addressed to the Instagram-scoped id of the person who wrote first. */
export function sendInstagramMessage(
  pageId: string,
  token: string,
  recipientId: string,
  text: string,
  fetcher: typeof fetch = fetch,
) {
  return call<{ recipient_id?: string; message_id?: string }>(`${pageId}/messages`, {
    method: 'POST',
    token,
    body: { recipient: { id: recipientId }, message: { text } },
  }, fetcher);
}

/** A Page's own insights for a day: impressions, engaged users, and the page's followers. */
export function pageInsights(pageId: string, token: string, since: string, until: string, fetcher: typeof fetch = fetch) {
  return call<{ data?: Array<{ name: string; values?: Array<{ value?: number; end_time?: string }> }> }>(
    `${pageId}/insights`,
    {
      method: 'GET',
      token,
      params: {
        metric: 'page_impressions,page_engaged_users,page_follows',
        period: 'day',
        since,
        until,
      },
    },
    fetcher,
  );
}

/** An Instagram professional account's daily reach and profile visits. */
export function instagramInsights(igUserId: string, token: string, since: string, until: string, fetcher: typeof fetch = fetch) {
  return call<{ data?: Array<{ name: string; values?: Array<{ value?: number; end_time?: string }> }> }>(
    `${igUserId}/insights`,
    {
      method: 'GET',
      token,
      params: { metric: 'reach,profile_views', period: 'day', since, until },
    },
    fetcher,
  );
}

/**
 * Ads, read only. One call per campaign for a period, from the ad account the owner grants. There
 * is no create, update or budget endpoint in this module and there will not be one from a screen
 * built in a day: a wrong click there spends a client's money.
 */
export function campaignInsights(
  adAccountId: string,
  token: string,
  input: { since: string; until: string },
  fetcher: typeof fetch = fetch,
) {
  const account = adAccountId.startsWith('act_') ? adAccountId : `act_${adAccountId}`;
  return call<{ data?: Array<{ campaign_id?: string; campaign_name?: string; spend?: string; impressions?: string; clicks?: string; actions?: Array<{ action_type?: string; value?: string }>; date_start?: string; date_stop?: string }> }>(
    `${account}/insights`,
    {
      method: 'GET',
      token,
      params: {
        level: 'campaign',
        fields: 'campaign_id,campaign_name,spend,impressions,clicks,actions,date_start,date_stop',
        time_range: JSON.stringify({ since: input.since, until: input.until }),
      },
    },
    fetcher,
  );
}

/** The pages a person administers, with the page token that publishes as the page. */
export function listManagedPages(userToken: string, fetcher: typeof fetch = fetch) {
  return call<{ data?: Array<{ id: string; name?: string; access_token?: string; instagram_business_account?: { id: string; username?: string } }> }>(
    'me/accounts',
    { method: 'GET', token: userToken, params: { fields: 'id,name,access_token,instagram_business_account{id,username}', limit: '100' } },
    fetcher,
  );
}

/** The code Meta hands back to the redirect URI, traded for a short-lived user token. */
export function exchangeCodeForToken(
  appId: string,
  appSecret: string,
  redirectUri: string,
  code: string,
  fetcher: typeof fetch = fetch,
) {
  return call<{ access_token?: string; expires_in?: number; token_type?: string }>('oauth/access_token', {
    method: 'GET',
    token: `${appId}|${appSecret}`,
    params: { client_id: appId, client_secret: appSecret, redirect_uri: redirectUri, code },
  }, fetcher);
}

/**
 * A short-lived user token traded for a long-lived one, so a connection does not die in an hour.
 * Meta returns `expires_in` in seconds; 60 days is the documented ceiling for a user token.
 */
export function exchangeLongLivedToken(
  appId: string,
  appSecret: string,
  shortToken: string,
  fetcher: typeof fetch = fetch,
) {
  return call<{ access_token?: string; expires_in?: number; token_type?: string }>('oauth/access_token', {
    method: 'GET',
    token: `${appId}|${appSecret}`,
    params: { grant_type: 'fb_exchange_token', client_id: appId, client_secret: appSecret, fb_exchange_token: shortToken },
  }, fetcher);
}

/** The OAuth dialog a page owner is sent to. One page, one account, one explicit grant. */
export function oauthDialogUrl(input: {
  appId: string;
  redirectUri: string;
  state: string;
  scopes: string[];
  version?: string;
  /** A Facebook Login for Business configuration. When set, it replaces the scope list. */
  configId?: string;
}): string {
  const url = new URL(`https://www.facebook.com/${input.version || process.env.META_GRAPH_VERSION || DEFAULT_GRAPH_VERSION}/dialog/oauth`);
  url.searchParams.set('client_id', input.appId);
  url.searchParams.set('redirect_uri', input.redirectUri);
  url.searchParams.set('state', input.state);
  url.searchParams.set('response_type', 'code');
  // A Business-type app may authenticate through a Login configuration instead of a scope list, and
  // Meta reads config_id and scope as alternatives: sending both is what produces a mismatch between
  // the app's dashboard configuration and the dialog it opens. So when a configuration id is
  // configured, it is the one that decides the permissions; the scope list stays for an app that has
  // no configuration yet, which is the case until META_LOGIN_CONFIG_ID is set.
  const configId = (input.configId ?? process.env.META_LOGIN_CONFIG_ID ?? '').trim();
  if (configId) {
    url.searchParams.set('config_id', configId);
  } else {
    url.searchParams.set('scope', input.scopes.join(','));
  }
  return url.toString();
}

/**
 * The exact permissions this service needs, and nothing else. Every one of them is here because a
 * screen calls it; a permission nobody uses is a permission that fails review.
 *
 * Only the scopes a Meta app with the Page content, Instagram content and business messaging use
 * cases can actually grant belong here. A scope whose use case is not enabled does not degrade:
 * the whole login dialog fails with "Invalid Scopes" and nothing connects, for a permission the
 * service barely uses. So the ads scopes are out until the ads work is real, alongside the Ads use
 * case: ads_read and business_management are requested when the report starts reading spend, not
 * before. The ads panel says it has no permission yet instead of failing.
 *
 * If Meta still refuses one of these, the connect does not die: the return route drops the scopes
 * Meta named and asks again with the rest (oauthRetryUrl), so one wrong scope costs that feature,
 * not the connection.
 */
export const REQUIRED_SCOPES = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_posts',
  'pages_manage_engagement',
  'pages_manage_metadata',
  'pages_messaging',
  'publish_video',
  'read_insights',
  'instagram_basic',
  'instagram_content_publish',
  'instagram_manage_comments',
  'instagram_manage_messages',
  'instagram_manage_insights',
];

/** True when this build asks Meta for the ads scopes. Off until the ads work starts. */
export function adsRequested(): boolean {
  return (REQUIRED_SCOPES as readonly string[]).includes('ads_read');
}

/**
 * The webhook signature check. Meta signs the raw body with the app secret and sends the digest in
 * X-Hub-Signature-256; a body that does not match is not from Meta, whatever it says inside.
 */
export async function verifyWebhookSignature(
  rawBody: string,
  header: string | undefined,
  appSecret: string,
): Promise<boolean> {
  if (!header || !header.startsWith('sha256=') || !appSecret) return false;
  const { createHmac, timingSafeEqual } = await import('node:crypto');
  const expected = createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex');
  const given = header.slice('sha256='.length);
  if (given.length !== expected.length) return false;
  try {
    return timingSafeEqual(Buffer.from(given, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
}
