import { Readable } from 'node:stream';
import type { IncomingMessage } from 'node:http';
import { describe, expect, it } from 'vitest';
import { readRawBody } from './resend.js';

const request = (chunks: Buffer[]) =>
  Readable.from(chunks) as unknown as IncomingMessage & { body?: unknown };

describe('Resend webhook ingress body limit', () => {
  it('accepts a body at the configured 256 KiB boundary', async () => {
    const body = Buffer.alloc(256 * 1024, 0x61);
    await expect(readRawBody(request([body]))).resolves.toBe(body.toString('utf8'));
  });

  it('rejects a streamed body over 256 KiB without retaining it', async () => {
    const body = Buffer.alloc(256 * 1024 + 1, 0x61);
    await expect(readRawBody(request([body]))).resolves.toBeNull();
  });

  it('applies the same byte limit to pre-parsed request bodies', async () => {
    const req = { body: 'a'.repeat(256 * 1024 + 1) } as unknown as IncomingMessage & { body?: unknown };
    await expect(readRawBody(req)).resolves.toBeNull();
  });
});
