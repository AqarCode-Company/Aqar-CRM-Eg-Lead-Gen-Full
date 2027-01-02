import type { IncomingMessage, ServerResponse } from 'http';
import { OPENAPI_SPEC } from '../_lib/openapiSpec.js';
import { sendJson } from '../_lib/http.js';
import { enforceIpRateLimit } from '../_lib/ipRateLimit.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!(await enforceIpRateLimit(req, res, 'api-v1-openapi', 120, 60))) return;
  sendJson(res, 200, OPENAPI_SPEC);
}
