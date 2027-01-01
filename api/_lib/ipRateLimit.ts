import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { getDbPool } from './db.js';

type RateLimitRequest = Pick<IncomingMessage, 'headers' | 'socket'> & { ip?: string };
type RateLimitResponse = Pick<ServerResponse, 'statusCode' | 'setHeader' | 'end'>;

function firstHeader(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return null;
  const candidate = raw.split(',')[0]?.trim();
  if (!candidate) return null;
  const normalized = candidate.toLowerCase().startsWith('::ffff:') ? candidate.slice(7) : candidate;
  return isIP(normalized) ? normalized : null;
}

export function clientIpForRateLimit(req: RateLimitRequest): string {
  return (
    firstHeader(req.headers['x-vercel-forwarded-for']) ??
    firstHeader(req.headers['cf-connecting-ip']) ??
    firstHeader(req.socket?.remoteAddress) ??
    firstHeader(req.ip) ??
    'unknown'
  );
}

function hashClientIp(ip: string): string {
  const secret = process.env.API_RATE_LIMIT_SECRET || process.env.DATABASE_URL || 'local-development-only';
  return createHmac('sha256', secret).update(ip, 'utf8').digest('hex');
}

/**
 * Shared, atomic IP rate limit for unauthenticated and non-workspace ingress.
 * Only an HMAC of the client IP is persisted; raw IP addresses never enter the table.
 */
export async function consumeIpRateLimit(
  req: RateLimitRequest,
  action: string,
  max: number,
  windowSeconds: number,
): Promise<boolean> {
  if (!action || !Number.isInteger(max) || max < 1 || !Number.isInteger(windowSeconds) || windowSeconds < 1) {
    throw new Error('Invalid IP rate-limit configuration.');
  }

  const result = await getDbPool().query<{ request_count: number }>(
    `with cleanup as (
       delete from crm.api_ingress_rate_limits
        where expires_at < now()
       returning 1
     ),
     bucket as (
       select to_timestamp(
         floor(extract(epoch from clock_timestamp()) / $3::numeric) * $3::numeric
       ) as window_start
     ),
     bumped as (
       insert into crm.api_ingress_rate_limits
         (action, ip_hash, window_start, request_count, expires_at)
       select $1, $2, bucket.window_start, 1,
              bucket.window_start + ($3::integer * interval '2 seconds')
         from bucket
       on conflict (action, ip_hash, window_start)
       do update set
         request_count = crm.api_ingress_rate_limits.request_count + 1,
         updated_at = now()
       returning request_count
     )
     select bumped.request_count, (select count(*) from cleanup) as pruned
       from bumped`,
    [action, hashClientIp(clientIpForRateLimit(req)), windowSeconds],
  );

  return Number(result.rows[0]?.request_count ?? max + 1) <= max;
}

export async function enforceIpRateLimit(
  req: RateLimitRequest,
  res: RateLimitResponse,
  action: string,
  max: number,
  windowSeconds: number,
): Promise<boolean> {
  let allowed: boolean;
  try {
    allowed = await consumeIpRateLimit(req, action, max, windowSeconds);
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.statusCode = 503;
    res.end(JSON.stringify({ error: 'Request protection is temporarily unavailable.' }));
    return false;
  }
  if (allowed) return true;

  res.setHeader('Retry-After', String(windowSeconds));
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.statusCode = 429;
  res.end(JSON.stringify({ error: 'Too many requests. Try again later.' }));
  return false;
}
