import type { IncomingMessage, ServerResponse } from 'http';
import { handleDbAction } from '../_lib/db.js';
import { readJsonBody, sendJson } from '../_lib/http.js';

/**
 * Catch-all for actions that have no file of their own (the assistant and token actions). Files
 * next to this one take precedence for their own names. Authentication, scoping and the action
 * allow-list all live in handleDbAction.
 */
export default async function handler(
  req: IncomingMessage & { body?: unknown; query?: Record<string, string | string[] | undefined> },
  res: ServerResponse,
) {
  const raw = req.query?.action;
  const action = (Array.isArray(raw) ? raw[0] : raw) ?? '';
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Use POST.' });
    return;
  }
  const result = await handleDbAction(action, await readJsonBody(req), req.headers);
  sendJson(res, result.status, result.body);
}
