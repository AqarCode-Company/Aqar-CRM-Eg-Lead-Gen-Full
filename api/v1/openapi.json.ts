import type { IncomingMessage, ServerResponse } from 'http';
import { OPENAPI_SPEC } from '../_lib/openapiSpec.js';
import { sendJson } from '../_lib/http.js';

export default function handler(_req: IncomingMessage, res: ServerResponse) {
  sendJson(res, 200, OPENAPI_SPEC);
}
