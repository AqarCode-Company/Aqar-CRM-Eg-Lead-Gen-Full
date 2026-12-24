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

/**
 * Where a record's attachment goes.
 *
 * The prefix is the workspace, then the record kind and its id, so one workspace's objects are
 * together, a record's files are together, and a key can be traced back to the row that owns it
 * without opening the database. The file name is kept, reduced to characters a URL and a bucket
 * accept: a name that carried `/` or `..` would escape the record's prefix.
 */
export function attachmentKey(workspaceId: string, entity: string, entityId: string, fileName: string): string {
  const safe = (value: string, max: number) => value.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-max);
  return `attachments/${safe(workspaceId, 80)}/${safe(entity, 20)}/${safe(entityId, 80)}/${safe(fileName, 120) || 'file'}`;
}

/** The outcome of one object write, in the same shape the WhatsApp copy uses. */
export type ObjectStoreResult =
  | { ok: true; key: string; bytes: number }
  | { ok: false; code: 'media_not_configured' | 'upload_failed'; error: string; missing?: string[] };

/**
 * Write bytes the API already holds. The WhatsApp path downloads first and uploads second because
 * Meta owns the source; an attachment is handed to the API in the request, so this is the second
 * half of that path on its own.
 */
export async function putObject(input: {
  config: MediaConfig;
  key: string;
  body: Buffer;
  contentType: string;
  fetcher?: typeof fetch;
  now?: Date;
}): Promise<ObjectStoreResult> {
  const fetcher = input.fetcher ?? fetch;
  const signed = signPutObject({
    config: input.config,
    key: input.key,
    body: input.body,
    contentType: input.contentType,
    now: input.now,
  });
  // `BodyInit` takes an ArrayBuffer-backed view; a Buffer typed as `Buffer<ArrayBufferLike>` is not
  // one, so the body goes out as the plain view over the same bytes.
  // The address the request goes to is built here, from the configured endpoint and the configured
  // bucket, with the key appended as a path and nothing else. Nothing a caller passes can supply a
  // host, a scheme or a port. The address the signature was computed over is then checked against
  // this one, so a key that would have changed the path is refused rather than sent.
  const configured = new URL(input.config.endpoint);
  const keyPath = input.key.split('/').map((segment) => encodeURIComponent(segment)).join('/');
  const target = new URL(`${configured.origin}/${encodeURIComponent(input.config.bucket)}/${keyPath}`);
  if (target.href !== signed.url) {
    return { ok: false, code: 'upload_failed', error: 'The signed address is not the configured bucket address.' };
  }
  const put = await fetcher(target, {
    method: 'PUT',
    headers: signed.headers,
    body: new Uint8Array(input.body.buffer, input.body.byteOffset, input.body.byteLength) as Uint8Array<ArrayBuffer>,
  });
  if (!put.ok) return { ok: false, code: 'upload_failed', error: `The bucket answered ${put.status}.` };
  return { ok: true, key: input.key, bytes: input.body.byteLength };
}

/** RFC 3986: what the signature is computed over. `encodeURIComponent` leaves !'()* alone. */
function rfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
}

/**
 * A time-limited GET URL for one stored object.
 *
 * The bucket is private, so a list of attachments cannot link to the object itself: the browser
 * would be refused. A presigned URL carries the signature in the query string, which is what lets a
 * download work without a public bucket and without the API proxying the bytes through a JSON
 * response it cannot stream. It is a URL and not an access grant: it expires, and it names one key.
 */
export function presignGetObject(input: {
  config: MediaConfig;
  key: string;
  expiresIn?: number;
  now?: Date;
}): string {
  const now = input.now ?? new Date();
  const expires = Math.min(Math.max(Math.trunc(input.expiresIn ?? 300), 1), 604800);
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const { endpoint, region, bucket, accessKeyId, secretAccessKey } = input.config;
  const url = new URL(`${endpoint}/${bucket}/${input.key}`);
  const canonicalUri = url.pathname
    .split('/')
    .map((segment) => encodeURIComponent(decodeURIComponent(segment)))
    .join('/');
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  // Sorted by parameter name, which is the order AWS signs.
  const query = [
    `X-Amz-Algorithm=AWS4-HMAC-SHA256`,
    `X-Amz-Credential=${rfc3986(`${accessKeyId}/${scope}`)}`,
    `X-Amz-Date=${amzDate}`,
    `X-Amz-Expires=${expires}`,
    `X-Amz-SignedHeaders=host`,
  ].join('&');
  const canonicalHeaders = `host:${url.host}\n`;
  const canonicalRequest = ['GET', canonicalUri, query, canonicalHeaders, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, dateStamp), region), 's3'), 'aws4_request');
  const signature = createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');
  return `${url.toString()}?${query}&X-Amz-Signature=${signature}`;
}
