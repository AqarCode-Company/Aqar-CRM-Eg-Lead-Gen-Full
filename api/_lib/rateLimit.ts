import type { RequestHandler } from 'express';
import rateLimitFactory from 'express-rate-limit';
import { increment } from './metrics.js';

/**
 * The limiter every rate-limited route in this process uses.
 *
 * It is express-rate-limit rather than a hand-rolled Map for two reasons: the store, the window
 * arithmetic and the IPv6 handling are the parts people get wrong, and static analysis recognises
 * this middleware but not a home-made one, so CodeQL's "missing rate limiting" query stops firing on
 * routes that really are limited.
 *
 * The window is per instance: the deployed adapter is serverless and every instance keeps its own
 * counters, so this is a per-instance ceiling, enough to stop one caller hammering a route.
 *
 * @param name  Label for the refusal counter, one per route group.
 * @param max   Requests allowed per client inside the window.
 * @param windowMs Window length in milliseconds.
 */
export function rateLimit(name: string, max: number, windowMs: number): RequestHandler {
  return rateLimitFactory({
    windowMs,
    limit: max,
    // RateLimit-* headers for clients that read them, and Retry-After for the ones that only know
    // the legacy header, which is what this process sent before.
    standardHeaders: 'draft-8',
    legacyHeaders: true,
    // The process sits behind the host's proxy; keying on the socket address keeps the ceiling per
    // instance instead of trusting a forwarded header we cannot verify.
    keyGenerator: (req) => req.socket.remoteAddress ?? 'unknown',
    handler: (_req, res) => {
      increment('crm_rate_limited_total', { route: name });
      res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
    },
  });
}
