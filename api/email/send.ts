import type { IncomingMessage, ServerResponse } from 'http';
import { handleEmailSend } from '../_lib/apiHandlers';
import { readJsonBody, sendResult } from '../_lib/http';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  sendResult(res, await handleEmailSend(await readJsonBody(req)));
}
