/**
 * A Node/Express-shaped req/res pair on top of a Workers Request/Response.
 *
 * The handlers under api/ were written for Vercel functions and for the Express
 * host in server.ts: they take (req, res), read req.body, req.query, req.params
 * and req.headers, and answer with res.status(...).json(...) or res.end(...).
 * Rewriting 146 files to fetch handlers would be a rewrite of the API; this
 * adapts the one boundary instead, so the handlers stay exactly as they are.
 *
 * What it deliberately does not do, because the api/ handlers do not need it:
 * server-sent events, res.write streaming to the client before the handler
 * returns, and `for await (const chunk of req)`. A handler that needs any of
 * those will be named in the pull request rather than silently half-working.
 */

export type HeaderMap = Record<string, string>;

export interface RequestShim {
  method: string;
  url: string;
  path: string;
  headers: HeaderMap;
  query: Record<string, string>;
  params: Record<string, string>;
  body: unknown;
  rawBody: string;
  socket: { remoteAddress: string };
  get(name: string): string;
  header(name: string): string;
  on(event: string, listener: (chunk?: unknown) => void): RequestShim;
}

export interface ResponseShim {
  statusCode: number;
  readonly headersSent: boolean;
  setHeader(name: string, value: string | number | readonly string[]): ResponseShim;
  getHeader(name: string): string | undefined;
  removeHeader(name: string): void;
  status(code: number): ResponseShim;
  type(value: string): ResponseShim;
  json(body: unknown): ResponseShim;
  send(body: unknown): ResponseShim;
  write(chunk: unknown): boolean;
  end(chunk?: unknown): ResponseShim;
  toResponse(): Response;
}

const encoder = new TextEncoder();

/** The short type names Express's res.type() understands, mapped the way it maps them. */
const SHORT_TYPES: Record<string, string> = {
  text: 'text/plain',
  html: 'text/html',
  json: 'application/json',
  xml: 'text/xml',
  csv: 'text/csv',
};

function headerValue(value: string | number | readonly string[]): string {
  return Array.isArray(value) ? value.join(', ') : String(value);
}

export function createRequestShim(request: Request, url: URL, rawBody: string): RequestShim {
  const headers: HeaderMap = {};
  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  const query: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    query[key] = value;
  });

  const shim: RequestShim = {
    method: request.method,
    url: `${url.pathname}${url.search}`,
    path: url.pathname,
    headers,
    query,
    params: {},
    body: undefined,
    rawBody,
    // Express reads this for the metrics loopback check; Cloudflare supplies the
    // client address in a header instead of on a socket.
    socket: { remoteAddress: request.headers.get('cf-connecting-ip') ?? '' },
    get(name: string): string {
      return headers[name.toLowerCase()] ?? '';
    },
    header(name: string): string {
      return shim.get(name);
    },
    on(event: string, listener: (chunk?: unknown) => void): RequestShim {
      // The body was already read before the handler was called, so replay it
      // synchronously: data then end, which is the order a Node stream emits.
      if (event === 'data' && rawBody) listener(Buffer.from(rawBody, 'utf8'));
      if (event === 'end') listener();
      return shim;
    },
  };
  return shim;
}

export function createResponseShim(): ResponseShim {
  let statusCode = 200;
  let sent = false;
  const headers = new Map<string, string>();
  const chunks: Uint8Array[] = [];

  function append(chunk: unknown): void {
    if (chunk === undefined || chunk === null) return;
    if (chunk instanceof Uint8Array) chunks.push(chunk);
    else if (typeof chunk === 'string') chunks.push(encoder.encode(chunk));
    else if (typeof chunk === 'object' && 'type' in (chunk as Record<string, unknown>) && (chunk as { type: string }).type === 'Buffer') {
      chunks.push(Uint8Array.from((chunk as { data: number[] }).data));
    } else chunks.push(encoder.encode(String(chunk)));
  }

  const res: ResponseShim = {
    statusCode,
    get headersSent(): boolean {
      return sent;
    },
    setHeader(name: string, value: string | number | readonly string[]): ResponseShim {
      headers.set(name.toLowerCase(), headerValue(value));
      return res;
    },
    getHeader(name: string): string | undefined {
      return headers.get(name.toLowerCase());
    },
    removeHeader(name: string): void {
      headers.delete(name.toLowerCase());
    },
    status(code: number): ResponseShim {
      statusCode = code;
      res.statusCode = code;
      return res;
    },
    type(value: string): ResponseShim {
      // Express's res.type() takes either a full type or a short name and appends the charset for
      // text types. `res.type('text')` is 'text/plain; charset=utf-8' there, so it has to be here:
      // a handler that echoes a challenge back as plain text must not answer 'text/text'.
      const mime = SHORT_TYPES[value] ?? (value.includes('/') ? value : `text/${value}`);
      const textual = mime.startsWith('text/') || mime === 'application/json' || mime.endsWith('+json');
      headers.set('content-type', textual ? `${mime}; charset=utf-8` : mime);
      return res;
    },
    json(body: unknown): ResponseShim {
      headers.set('content-type', 'application/json; charset=utf-8');
      chunks.length = 0;
      chunks.push(encoder.encode(JSON.stringify(body)));
      sent = true;
      return res;
    },
    send(body: unknown): ResponseShim {
      if (typeof body === 'object' && body !== null && !(body instanceof Uint8Array)) return res.json(body);
      if (!headers.has('content-type')) headers.set('content-type', 'text/html; charset=utf-8');
      chunks.length = 0;
      append(body);
      sent = true;
      return res;
    },
    write(chunk: unknown): boolean {
      append(chunk);
      return true;
    },
    end(chunk?: unknown): ResponseShim {
      append(chunk);
      sent = true;
      return res;
    },
    toResponse(): Response {
      const body = chunks.length === 1 ? chunks[0] : concat(chunks);
      const responseHeaders = new Headers();
      headers.forEach((value, key) => responseHeaders.set(key, value));
      // 204 and 304 must not carry a body.
      if (statusCode === 204 || statusCode === 304) return new Response(null, { status: statusCode, headers: responseHeaders });
      return new Response(body, { status: statusCode, headers: responseHeaders });
    },
  };
  return res;
}

function concat(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

/** Reads the request body once, as text, and leaves JSON parsing to the route table. */
export async function readBody(request: Request): Promise<string> {
  if (request.method === 'GET' || request.method === 'HEAD') return '';
  return await request.text();
}
