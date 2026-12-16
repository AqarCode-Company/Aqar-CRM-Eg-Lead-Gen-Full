import type { IncomingMessage, ServerResponse } from 'http';
import { OPENAPI_SPEC } from '../_lib/openapiSpec';
import { sendJson } from '../_lib/http';

export default function handler(_req: IncomingMessage, res: ServerResponse) {
  sendJson(res, 200, OPENAPI_SPEC);
}
