import { lookup as dnsLookup } from 'node:dns/promises';
import type { LookupFunction } from 'node:net';
import { request as httpsRequest, Agent as HttpsAgent } from 'node:https';
import { request as httpRequest, Agent as HttpAgent } from 'node:http';

export interface PublicAddress {
  address: string;
  family: number;
}

export interface PublicHostResolution {
  ok: true;
  addresses: PublicAddress[];
}

export interface RejectedHostResolution {
  ok: false;
  reason: string;
}

export type HostResolution = PublicHostResolution | RejectedHostResolution;

function privateAddress(address: string): boolean {
  if (address.includes(':')) {
    const lower = address.toLowerCase();
    if (lower.startsWith('::ffff:')) return true;
    const first = Number.parseInt(lower.split(':')[0] || '0', 16);
    if ((first & 0xe000) !== 0x2000) return true; // only global unicast 2000::/3
    return lower.startsWith('2001:db8:') || lower.startsWith('2001:10:') || lower.startsWith('2001:0:') || lower.startsWith('2002:');
  }

  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b, c] = parts;
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 2 || b === 88 && c === 99 || b === 168)) ||
    (a === 198 && (b === 18 || b === 19 || b === 51)) ||
    (a === 203 && b === 0 && c === 113)
  );
}

export async function resolvePublicHost(
  hostname: string,
  resolver: typeof dnsLookup = dnsLookup,
): Promise<HostResolution> {
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    return { ok: false, reason: 'Local hostnames are not allowed.' };
  }
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname) || hostname.includes(':')) {
    return { ok: false, reason: 'IP literals are not allowed.' };
  }
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const records = await Promise.race([
      resolver(hostname, { all: true, verbatim: true }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('DNS lookup timed out.')), 5000);
      }),
    ]);
    if (records.length === 0 || records.some((record) => privateAddress(record.address))) {
      return { ok: false, reason: 'Host does not resolve exclusively to public addresses.' };
    }
    return { ok: true, addresses: records };
  } catch {
    return { ok: false, reason: 'Host could not be resolved.' };
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export async function fetchPinnedPublicHttp(
  input: string | URL,
  init: RequestInit = {},
  options: { timeoutMs?: number; maxBytes?: number; resolution?: PublicHostResolution } = {},
): Promise<Response> {
  const url = new URL(input.toString());
  if (url.protocol !== 'http:' || url.username || url.password || (url.port && url.port !== '80')) {
    throw new Error('Only public HTTP URLs on the standard port are allowed.');
  }

  const resolution = options.resolution ?? await resolvePublicHost(url.hostname);
  if (!resolution.ok || resolution.addresses.length === 0) {
    throw new Error('Destination host is not public.');
  }

  const address = resolution.addresses[0];
  const timeoutMs = options.timeoutMs ?? 15_000;
  const maxBytes = options.maxBytes ?? 2_000_000;
  const lookupPinned: LookupFunction = (_hostname, lookupOptions, callback) => {
    if (typeof lookupOptions === 'object' && lookupOptions.all) {
      callback(null, [address]);
      return;
    }
    callback(null, address.address, address.family);
  };

  return new Promise<Response>((resolve, reject) => {
    const agent = new HttpAgent({ keepAlive: false, lookup: lookupPinned });
    const request = httpRequest(url, {
      method: init.method ?? 'GET',
      headers: headersRecord(init.headers),
      agent,
      lookup: lookupPinned,
    }, (response) => {
      const chunks: Buffer[] = [];
      let bytes = 0;
      response.on('data', (chunk: Buffer | string) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytes += buffer.length;
        if (bytes > maxBytes) {
          request.destroy(new Error('Response exceeded the configured size limit.'));
          return;
        }
        chunks.push(buffer);
      });
      response.on('error', (error) => {
        agent.destroy();
        reject(error);
      });
      response.on('end', () => {
        agent.destroy();
        const status = response.statusCode ?? 502;
        const body = status === 204 || status === 304 ? null : Buffer.concat(chunks);
        resolve(new Response(body, {
          status,
          statusText: response.statusMessage,
          headers: responseHeaders(response.headers),
        }));
      });
    });

    request.setTimeout(timeoutMs, () => request.destroy(new Error('Outbound request timed out.')));
    request.on('error', (error) => {
      agent.destroy();
      reject(error);
    });

    const signal = init.signal;
    if (signal) {
      if (signal.aborted) request.destroy(new Error('Outbound request was aborted.'));
      else signal.addEventListener('abort', () => request.destroy(new Error('Outbound request was aborted.')), { once: true });
    }

    const body = init.body;
    if (body == null) request.end();
    else if (typeof body === 'string' || Buffer.isBuffer(body) || body instanceof Uint8Array) request.end(body);
    else if (body instanceof ArrayBuffer) request.end(Buffer.from(body));
    else request.destroy(new Error('Unsupported outbound request body type.'));
  });
}

function headersRecord(input: RequestInit['headers'] | undefined): Record<string, string> {
  const headers = new Headers(input);
  if (!headers.has('accept-encoding')) headers.set('accept-encoding', 'identity');
  return Object.fromEntries(headers.entries());
}

function responseHeaders(input: import('node:http').IncomingHttpHeaders): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(input)) {
    if (Array.isArray(value)) value.forEach((entry) => headers.append(name, entry));
    else if (typeof value === 'string') headers.set(name, value);
  }
  return headers;
}

/**
 * Performs a single HTTPS request pinned to an address from the same DNS resolution
 * that passed the public-address check. Redirects are deliberately returned to the caller.
 */
export async function fetchPinnedPublicHttps(
  input: string | URL,
  init: RequestInit = {},
  options: { timeoutMs?: number; maxBytes?: number; resolution?: PublicHostResolution } = {},
): Promise<Response> {
  const url = new URL(input.toString());
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) {
    throw new Error('Only public HTTPS URLs on the standard port are allowed.');
  }

  const resolution = options.resolution ?? await resolvePublicHost(url.hostname);
  if (!resolution.ok || resolution.addresses.length === 0) {
    throw new Error('Destination host is not public.');
  }

  const address = resolution.addresses[0];
  const timeoutMs = options.timeoutMs ?? 15_000;
  const maxBytes = options.maxBytes ?? 2_000_000;
  const lookupPinned: LookupFunction = (_hostname, lookupOptions, callback) => {
    if (typeof lookupOptions === 'object' && lookupOptions.all) {
      callback(null, [address]);
      return;
    }
    callback(null, address.address, address.family);
  };

  return new Promise<Response>((resolve, reject) => {
    const agent = new HttpsAgent({ keepAlive: false, lookup: lookupPinned });
    // Keep the original host for TLS and HTTP identity while the custom lookup pins the socket to the verified public IP.
    // codeql[js/request-forgery]

    const request = httpsRequest(url, {
      method: init.method ?? 'GET',
      headers: headersRecord(init.headers),
      agent,
      lookup: lookupPinned,
      servername: url.hostname,
    }, (response) => {
      const chunks: Buffer[] = [];
      let bytes = 0;
      response.on('data', (chunk: Buffer | string) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytes += buffer.length;
        if (bytes > maxBytes) {
          request.destroy(new Error('Response exceeded the configured size limit.'));
          return;
        }
        chunks.push(buffer);
      });
      response.on('error', (error) => {
        agent.destroy();
        reject(error);
      });
      response.on('end', () => {
        agent.destroy();
        const status = response.statusCode ?? 502;
        const body = status === 204 || status === 304 ? null : Buffer.concat(chunks);
        resolve(new Response(body, {
          status,
          statusText: response.statusMessage,
          headers: responseHeaders(response.headers),
        }));
      });
    });

    request.setTimeout(timeoutMs, () => request.destroy(new Error('Outbound request timed out.')));
    request.on('error', (error) => {
      agent.destroy();
      reject(error);
    });

    const signal = init.signal;
    if (signal) {
      if (signal.aborted) {
        request.destroy(new Error('Outbound request was aborted.'));
      } else {
        signal.addEventListener('abort', () => request.destroy(new Error('Outbound request was aborted.')), { once: true });
      }
    }

    const body = init.body;
    if (body == null) request.end();
    else if (typeof body === 'string' || Buffer.isBuffer(body) || body instanceof Uint8Array) request.end(body);
    else if (body instanceof ArrayBuffer) request.end(Buffer.from(body));
    else {
      request.destroy(new Error('Unsupported outbound request body type.'));
    }
  });
}
