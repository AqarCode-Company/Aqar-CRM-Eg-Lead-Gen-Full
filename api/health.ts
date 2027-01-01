import type { IncomingMessage, ServerResponse } from 'http';
import { applyCors } from './_lib/http.js';
import { HEALTH_BODY } from './_lib/apiHandlers.js';
import { enforceIpRateLimit } from './_lib/ipRateLimit.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (applyCors(req, res)) return;
  if (!(await enforceIpRateLimit(req, res, 'api-health', 120, 60))) return;
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.end(JSON.stringify(HEALTH_BODY));
}
