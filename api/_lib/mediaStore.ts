/**
 * Where WhatsApp media goes: an S3-compatible bucket, configured by environment, never by a value in
 * the repo.
 *
 * Two rules, both deliberate:
 *   - fail closed. If any of the five variables is missing, this returns a typed refusal and nothing
 *     is written. There is no local-disk fallback, because a file on a serverless function's disk is
 *     gone on the next invocation and the inbox would show a message whose picture silently vanished.
 *   - the message is never blocked by the bucket. The row is written first and the media path is
 *     filled in after a successful upload, so a broken bucket costs the attachment, not the message.
 *
 * Meta's media URLs expire, which is why the bytes are copied here rather than linked.
 */
import { createHash, createHmac } from 'node:crypto';

export interface MediaConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export type MediaConfigResult =
  | { ok: true; config: MediaConfig }
  | { ok: false; code: 'media_not_configured'; missing: string[] };

/** The five variables, read once. Nothing here has a default that could point at the wrong bucket. */
export function mediaConfig(env: NodeJS.ProcessEnv = process.env): MediaConfigResult {
  const names = ['S3_ENDPOINT', 'S3_REGION', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const;
  const missing = names.filter((name) => !env[name] || !String(env[name]).trim());
  if (missing.length) return { ok: false, code: 'media_not_configured', missing: [...missing] };
  return {
    ok: true,
    config: {
      endpoint: String(env.S3_ENDPOINT).replace(/\/+$/, ''),
      region: String(env.S3_REGION),
      bucket: String(env.S3_BUCKET),
      accessKeyId: String(env.S3_ACCESS_KEY_ID),
      secretAccessKey: String(env.S3_SECRET_ACCESS_KEY),
    },
  };
}

/** A key that cannot collide and cannot escape its prefix: channel account, media id, extension. */
export function mediaKey(channelAccountId: string, mediaId: string, mime: string | null): string {
  const safe = (value: string) => value.replace(/[^a-zA-Z0-9._-]/g, '_');
  const ext = mime && mime.includes('/') ? mime.split('/')[1].split('+')[0].replace(/[^a-z0-9]/gi, '') : 'bin';
  return `whatsapp/${safe(channelAccountId)}/${safe(mediaId)}.${ext}`;
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * AWS Signature Version 4 for a single PUT. Written out rather than pulled in as an SDK: one request,
 * one verb, and a dependency for this would be a megabyte of client for thirty lines of signing.
 */
export function signPutObject(input: {
  config: MediaConfig;
  key: string;
  body: Buffer;
  contentType: string;
  now?: Date;
}): { url: string; headers: Record<string, string> } {
  const now = input.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const { endpoint, region, bucket, accessKeyId, secretAccessKey } = input.config;
  const url = new URL(`${endpoint}/${bucket}/${input.key}`);
  const host = url.host;
  const canonicalUri = url.pathname
    .split('/')
    .map((segment) => encodeURIComponent(decodeURIComponent(segment)))
    .join('/');
  const payloadHash = sha256Hex(input.body);
  const canonicalHeaders =
    `content-type:${input.contentType}\n` + `host:${host}\n` + `x-amz-content-sha256:${payloadHash}\n` + `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = ['PUT', canonicalUri, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, dateStamp), region), 's3'), 'aws4_request');
  const signature = createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');
  return {
    url: url.toString(),
    headers: {
      'content-type': input.contentType,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  };
}

export type MediaStoreResult =
  | { ok: true; key: string; bytes: number }
  | { ok: false; code: 'media_not_configured' | 'download_failed' | 'upload_failed'; error: string; missing?: string[] };

/**
 * Copy one WhatsApp media object from Meta to the bucket. Meta returns a short-lived URL from the
 * media id, and that URL needs the same token as the first call.
 */
export async function storeWhatsappMedia(input: {
  mediaId: string;
  mime: string | null;
  token: string;
  channelAccountId: string;
  graphBase: string;
  fetcher?: typeof fetch;
  env?: NodeJS.ProcessEnv;
}): Promise<MediaStoreResult> {
  const config = mediaConfig(input.env);
  if (!config.ok) {
    return { ok: false, code: 'media_not_configured', error: `Media storage is not configured: ${config.missing.join(', ')} missing.`, missing: config.missing };
  }
  const fetcher = input.fetcher ?? fetch;
  const meta = await fetcher(`${input.graphBase}/${encodeURIComponent(input.mediaId)}`, {
    headers: { Authorization: `Bearer ${input.token}` },
  });
  const metaBody = (await meta.json().catch(() => ({}))) as { url?: string; mime_type?: string; error?: { message?: string } };
  if (!meta.ok || !metaBody.url) {
    return { ok: false, code: 'download_failed', error: metaBody.error?.message ?? `Meta returned no media url (${meta.status}).` };
  }
  const file = await fetcher(metaBody.url, { headers: { Authorization: `Bearer ${input.token}` } });
  if (!file.ok) return { ok: false, code: 'download_failed', error: `The media url answered ${file.status}.` };
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = input.mime ?? metaBody.mime_type ?? 'application/octet-stream';
  const key = mediaKey(input.channelAccountId, input.mediaId, mime);
  const signed = signPutObject({ config: config.config, key, body: bytes, contentType: mime });
  const put = await fetcher(signed.url, { method: 'PUT', headers: signed.headers, body: bytes });
  if (!put.ok) return { ok: false, code: 'upload_failed', error: `The bucket answered ${put.status}.` };
  return { ok: true, key, bytes: bytes.byteLength };
}
