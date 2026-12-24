import type { IncomingMessage, ServerResponse } from 'http';
import { handleEmailSend } from '../_lib/apiHandlers.js';
import { applyCors, readJsonBody, sendResult } from '../_lib/http.js';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  if (applyCors(req, res)) return;
  sendResult(res, await handleEmailSend(await readJsonBody(req), req.headers));
}
