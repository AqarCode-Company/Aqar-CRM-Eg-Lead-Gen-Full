import type { IncomingMessage, ServerResponse } from 'http';
import { handleDbAction } from '../_lib/db.js';
import { readJsonBody, sendJson } from '../_lib/http.js';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  const result = await handleDbAction(
    'competitor-capability-coverage',
    await readJsonBody(req),
    req.headers,
  );
  sendJson(res, result.status, result.body);
}
