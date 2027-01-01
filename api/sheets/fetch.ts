import type { IncomingMessage, ServerResponse } from 'http';
import { handleSheetsFetch } from '../_lib/apiHandlers.js';
import { applyCors, readJsonBody, RequestBodyError, sendJson, sendResult } from '../_lib/http.js';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  if (applyCors(req, res)) return;
  try {
    const body = await readJsonBody(req);
    sendResult(res, await handleSheetsFetch(body, req.headers));
  } catch (error) {
    const failure = error instanceof RequestBodyError
      ? error
      : new RequestBodyError(400, 'Request body could not be read.');
    sendJson(res, failure.status, { error: failure.message });
  }
}
