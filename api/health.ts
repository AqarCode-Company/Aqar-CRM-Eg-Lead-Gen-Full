import type { IncomingMessage, ServerResponse } from 'http';
import { HEALTH_BODY } from './_lib/apiHandlers';
import { sendJson } from './_lib/http';

export default function handler(_req: IncomingMessage, res: ServerResponse) {
  sendJson(res, 200, HEALTH_BODY);
}
