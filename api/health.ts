import type { IncomingMessage, ServerResponse } from 'http';
import { HEALTH_BODY } from './_lib/apiHandlers.js';

export default function handler(_req: IncomingMessage, res: ServerResponse) {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.end(JSON.stringify(HEALTH_BODY));
}
