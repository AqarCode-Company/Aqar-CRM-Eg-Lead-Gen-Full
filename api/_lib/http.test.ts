import { Readable } from 'node:stream';
import type { IncomingMessage } from 'node:http';
import { describe, expect, it } from 'vitest';
import { readJsonBody, RequestBodyError } from './http.js';

const request = (chunks: Buffer[]) =>
  Readable.from(chunks) as unknown as IncomingMessage & { body?: unknown };

describe('shared JSON API ingress', () => {
  it('parses a valid streamed JSON request', async () => {
    await expect(readJsonBody(request([Buffer.from('{"action":"read"}')]))).resolves.toEqual({ action: 'read' });
  });

  it('rejects malformed JSON instead of silently converting it to an empty request', async () => {
    await expect(readJsonBody(request([Buffer.from('{"broken":')]))).rejects.toMatchObject({
      name: 'RequestBodyError',
      status: 400,
    });
  });

  it('rejects streamed payloads over 8 MiB and stops retaining chunks', async () => {
    const oversized = Buffer.alloc(8 * 1024 * 1024 + 1, 0x61);
    await expect(readJsonBody(request([oversized]))).rejects.toBeInstanceOf(RequestBodyError);
    await expect(readJsonBody(request([oversized]))).rejects.toMatchObject({ status: 413 });
  });

  it('applies the same limit to platform-preparsed request bodies', async () => {
    const req = { body: { payload: 'x'.repeat(2 * 1024 * 1024 + 1) } } as unknown as IncomingMessage & { body?: unknown };
    await expect(readJsonBody(req)).rejects.toMatchObject({ status: 413 });
  });
});
