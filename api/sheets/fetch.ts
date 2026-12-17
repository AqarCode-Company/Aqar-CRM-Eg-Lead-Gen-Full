import type { IncomingMessage, ServerResponse } from 'http';
import { handleSheetsFetch } from '../_lib/apiHandlers.js';
import { readJsonBody, sendResult } from '../_lib/http.js';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  sendResult(res, await handleSheetsFetch(await readJsonBody(req), req.headers));
}
