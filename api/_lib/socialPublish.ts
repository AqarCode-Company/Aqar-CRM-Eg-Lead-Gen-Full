/**
 * Publishing, and the tick that publishes what is due.
 *
 * The rules are the same for a manual publish and for the tick: the post must be approved, the
 * account must be connected, and the format must have the file it needs. Anything else is a
 * refusal with a reason, and the post stays where it is. A failed publish is a `failed` row with
 * Meta's own message on it, never a silent retry loop: a retry that posts twice to a client's page
 * is worse than a post that did not go out.
 */
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { accountToken, asRecord, num, text } from './socialAccounts.js';
import {
  createInstagramContainer,
  publishInstagramContainer,
  publishPagePhoto,
  publishPagePost,
  publishPagePostWithMedia,
  publishPageVideo,
  uploadUnpublishedPagePhoto,
} from './socialGraph.js';
import type { PostRow } from './social.js';

interface PublishablePost extends PostRow {
  platform: 'facebook_page' | 'instagram_business';
  page_id: string | null;
  external_account_id: string | null;
}

function mediaUrls(value: string | null): string[] {
  if (!value) return [];
  return value
    .split(/[\s,]+/)
    .map((entry) => entry.trim())
    .filter((entry) => /^https?:\/\//i.test(entry));
}

function captionOf(post: PublishablePost): string {
  const parts = [post.caption ?? ''];
  if (post.hashtags) parts.push(post.hashtags);
  return parts.filter(Boolean).join('\n\n').slice(0, 20000);
}

/**
 * What this format needs before it can go out. Said as a sentence the screen can show, because the
 * missing piece is something the owner has to supply.
 */
export function missingForPublish(post: {
  format: string;
  mediaUrl: string | null;
  caption: string | null;
  platform: string;
}): string | null {
  if (!post.caption || !post.caption.trim()) return 'The post has no words yet.';
  const files = mediaUrls(post.mediaUrl);
  if (post.format === 'text') {
    if (post.platform !== 'facebook_page') return 'Instagram has no text-only post; this one needs a picture.';
    return null;
  }
  if (post.format === 'carousel' && files.length < 2) return 'A carousel needs at least two pictures, one URL each.';
  if (files.length === 0) return 'This format publishes a file, and no file URL is attached to it.';
  if (post.format === 'reel' && post.platform === 'instagram_business' && !/\.(mp4|mov|m4v)(\?|$)/i.test(files[0])) {
    return 'A reel publishes a video file; the URL attached is not a video.';
  }
  return null;
}

/** Publish one post. The caller has already checked that it is allowed to be published. */
async function publishOne(
  workspaceId: string,
  post: PublishablePost,
  fetcher: typeof fetch,
): Promise<{ ok: true; externalId: string } | { ok: false; error: string }> {
  const connected = await accountToken(workspaceId, post.account_id);
  if (!connected.ok) {
    const body = connected.result.body as { error?: string };
    return { ok: false, error: body.error ?? 'The account is not connected.' };
  }
  const token = connected.token;
  const files = mediaUrls(post.media_url);
  const caption = captionOf(post);
  const target = post.external_account_id ?? post.page_id ?? '';

  if (post.platform === 'facebook_page') {
    if (!target) return { ok: false, error: 'This account has no page id.' };
    if (post.format === 'text') {
      const result = await publishPagePost(target, token, { message: caption }, fetcher);
      return result.ok && result.data?.id
        ? { ok: true, externalId: result.data.id }
        : { ok: false, error: result.error ?? 'Meta refused the post.' };
    }
    if (post.format === 'reel' || post.format === 'story') {
      const result = await publishPageVideo(target, token, { fileUrl: files[0], description: caption }, fetcher);
      return result.ok && result.data?.id
        ? { ok: true, externalId: result.data.id }
        : { ok: false, error: result.error ?? 'Meta refused the video.' };
    }
    if (files.length === 1) {
      const result = await publishPagePhoto(target, token, { url: files[0], caption }, fetcher);
      const id = result.data?.post_id ?? result.data?.id;
      return result.ok && id ? { ok: true, externalId: id } : { ok: false, error: result.error ?? 'Meta refused the photo.' };
    }
    // A Page carries several pictures by uploading them unpublished first, then naming them on the
    // feed post. That is Meta's own route, not a workaround.
    const uploaded: string[] = [];
    for (const url of files.slice(0, 10)) {
      const upload = await uploadUnpublishedPagePhoto(target, token, url, fetcher);
      if (!upload.ok || !upload.data?.id) {
        return { ok: false, error: upload.error ?? 'A photo could not be uploaded.' };
      }
      uploaded.push(upload.data.id);
    }
    const result = await publishPagePostWithMedia(target, token, { message: caption, mediaIds: uploaded }, fetcher);
    return result.ok && result.data?.id
      ? { ok: true, externalId: result.data.id }
      : { ok: false, error: result.error ?? 'Meta refused the post.' };
  }

  // Instagram: a container, then a publish. The account id is the target; the page only owns it.
  if (!target) return { ok: false, error: 'This Instagram account has no account id.' };
  if (post.format === 'carousel') {
    const children: string[] = [];
    for (const url of files.slice(0, 10)) {
      const item = await createInstagramContainer(
        target,
        token,
        { imageUrl: url, caption: '', isCarouselItem: true },
        fetcher,
      );
      if (!item.ok || !item.data?.id) return { ok: false, error: item.error ?? 'A carousel item was refused.' };
      children.push(item.data.id);
    }
    const container = await createInstagramContainer(
      target,
      token,
      { caption, mediaType: 'CAROUSEL', children },
      fetcher,
    );
    if (!container.ok || !container.data?.id) return { ok: false, error: container.error ?? 'The carousel was refused.' };
    const published = await publishInstagramContainer(target, token, container.data.id, fetcher);
    return published.ok && published.data?.id
      ? { ok: true, externalId: published.data.id }
      : { ok: false, error: published.error ?? 'Meta refused to publish the carousel.' };
  }
  const isVideo = post.format === 'reel' || post.format === 'story';
  const container = await createInstagramContainer(
    target,
    token,
    {
      ...(isVideo ? { videoUrl: files[0] } : { imageUrl: files[0] }),
      caption,
      mediaType: post.format === 'reel' ? 'REELS' : post.format === 'story' ? 'STORIES' : null,
    },
    fetcher,
  );
  if (!container.ok || !container.data?.id) return { ok: false, error: container.error ?? 'The container was refused.' };
  const published = await publishInstagramContainer(target, token, container.data.id, fetcher);
  return published.ok && published.data?.id
    ? { ok: true, externalId: published.data.id }
    : { ok: false, error: published.error ?? 'Meta refused to publish.' };
}

async function loadPublishable(workspaceId: string, id: string): Promise<PublishablePost | null> {
  const row = (
    await getDbPool().query<PublishablePost>(
      `select p.id, p.calendar_id, p.account_id, p.position, p.slot_date, p.slot_time, p.format, p.pillar,
              p.pain_key, p.audience, p.headline, p.caption, p.hashtags, p.design_brief, p.video_brief,
              p.media_url, p.status, p.edited, p.approved_at, p.scheduled_at, p.published_at, p.external_id,
              p.error, a.platform, a.page_id, a.external_id external_account_id
         from crm.social_posts p join crm.social_accounts a on a.id = p.account_id
        where p.id = $1 and p.workspace_id = $2`,
      [id, workspaceId],
    )
  ).rows[0];
  return row ?? null;
}

/**
 * Publish one row and record what happened. Shared by the owner's press and by the timer, so a
 * scheduled post and a manual publish end in the same state and the same error text.
 */
async function publishAndRecord(
  workspaceId: string,
  post: PublishablePost,
  fetcher: typeof fetch,
): Promise<{ ok: true; externalId: string } | { ok: false; error: string }> {
  const result = await publishOne(workspaceId, post, fetcher);
  const pool = getDbPool();
  if (!result.ok) {
    await pool.query(
      `update crm.social_posts set status = 'failed', error = $3, updated_at = now()
        where id = $1 and workspace_id = $2`,
      [post.id, workspaceId, result.error.slice(0, 500)],
    );
    return result;
  }
  await pool.query(
    `update crm.social_posts
        set status = 'published', published_at = now(), external_id = $3, error = null, updated_at = now()
      where id = $1 and workspace_id = $2`,
    [post.id, workspaceId, result.externalId],
  );
  return result;
}

/** Publish now, at the owner's press. Only an approved or scheduled post may go out. */
export async function publishPost(user: AuthUser, body: unknown, fetcher: typeof fetch = fetch): Promise<DbApiResult> {
  const id = text(asRecord(body).id, 80);
  if (!id) return { status: 400, body: { code: 'no_id', error: 'Which post?' } };
  const post = await loadPublishable(user.uid, id);
  if (!post) return { status: 404, body: { code: 'not_found', error: 'No such post.' } };
  if (post.status !== 'approved' && post.status !== 'scheduled') {
    return { status: 409, body: { code: 'not_approved', error: 'Only an approved post is published.' } };
  }
  const missing = missingForPublish({
    format: post.format,
    mediaUrl: post.media_url,
    caption: post.caption,
    platform: post.platform,
  });
  if (missing) return { status: 409, body: { code: 'missing_media', error: missing } };

  const result = await publishAndRecord(user.uid, post, fetcher);
  if (!result.ok) return { status: 502, body: { code: 'publish_failed', error: result.error } };
  return { status: 200, body: { published: true, externalId: result.externalId } };
}

/**
 * The tick. Everything approved and due goes out, oldest first, a few at a time. The screen calls
 * this while it is open; a cron entry calling the same action is the only thing needed to make it
 * independent of the screen, and this file does not assume one exists.
 */
export async function tick(user: AuthUser, body: unknown, fetcher: typeof fetch = fetch): Promise<DbApiResult> {
  const limit = Math.max(1, Math.min(10, Math.round(num(asRecord(body).limit) ?? 3)));
  const due = (
    await getDbPool().query<{ id: string }>(
      `select id from crm.social_posts
        where workspace_id = $1 and status = 'scheduled' and scheduled_at <= now()
        order by scheduled_at asc
        limit $2`,
      [user.uid, limit],
    )
  ).rows;
  const published: string[] = [];
  const failed: Array<{ id: string; error: string }> = [];
  for (const row of due) {
    const result = await publishPost(user, { id: row.id }, fetcher);
    if (result.status === 200) published.push(row.id);
    else failed.push({ id: row.id, error: (result.body as { error?: string }).error ?? 'failed' });
  }
  const waiting = (
    await getDbPool().query<{ count: number }>(
      `select count(*)::int count from crm.social_posts where workspace_id = $1 and status = 'scheduled'`,
      [user.uid],
    )
  ).rows[0];
  return { status: 200, body: { published, failed, stillScheduled: waiting?.count ?? 0 } };
}

/**
 * The timer's entry point: everything scheduled and due, in any workspace, with no user in the
 * request. The screen's tick and this share the same publish path, so a post cannot go out one way
 * and fail the other. Called by `api/cron/social.ts` under a secret.
 */
export async function publishDueAcrossWorkspaces(
  limit = 5,
  fetcher: typeof fetch = fetch,
): Promise<{ published: string[]; failed: Array<{ id: string; error: string }>; stillScheduled: number }> {
  const due = (
    await getDbPool().query<{ id: string; workspace_id: string }>(
      `select id, workspace_id from crm.social_posts
        where status = 'scheduled' and scheduled_at <= now()
        order by scheduled_at asc
        limit $1`,
      [Math.max(1, Math.min(25, Math.round(limit)))],
    )
  ).rows;
  const published: string[] = [];
  const failed: Array<{ id: string; error: string }> = [];
  for (const row of due) {
    const post = await loadPublishable(row.workspace_id, row.id);
    if (!post) {
      failed.push({ id: row.id, error: 'The post disappeared between the query and the publish.' });
      continue;
    }
    const missing = missingForPublish({
      format: post.format,
      mediaUrl: post.media_url,
      caption: post.caption,
      platform: post.platform,
    });
    if (missing) {
      await getDbPool().query(
        `update crm.social_posts set status = 'failed', error = $3, updated_at = now()
          where id = $1 and workspace_id = $2`,
        [row.id, row.workspace_id, missing],
      );
      failed.push({ id: row.id, error: missing });
      continue;
    }
    const result = await publishAndRecord(row.workspace_id, post, fetcher);
    if (result.ok) published.push(row.id);
    else failed.push({ id: row.id, error: result.error });
  }
  const waiting = (
    await getDbPool().query<{ count: number }>(
      `select count(*)::int count from crm.social_posts where status = 'scheduled'`,
    )
  ).rows[0];
  return { published, failed, stillScheduled: waiting?.count ?? 0 };
}
