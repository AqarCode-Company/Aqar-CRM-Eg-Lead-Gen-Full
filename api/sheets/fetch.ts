import type { IncomingMessage, ServerResponse } from 'http';
import { handleSheetsFetch } from '../_lib/apiHandlers.js';
import { applyCors, readJsonBody, RequestBodyError, sendJson, sendResult } from '../_lib/http.js';
import { enforceIpRateLimit } from '../_lib/ipRateLimit.js';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  if (applyCors(req, res)) return;
  if (!(await enforceIpRateLimit(req, res, 'api-sheets-fetch', 30, 60))) return;
  let body: unknown;
  try {
    body = await readJsonBody(req);
  } catch (error) {
    const failure = error instanceof RequestBodyError
      ? error
      : new RequestBodyError(400, 'Request body could not be read.');
    sendJson(res, failure.status, { error: failure.message });
    return;
  }
  sendResult(res, await handleSheetsFetch(body, req.headers));
}
