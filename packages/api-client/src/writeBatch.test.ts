import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_WRITE_BATCH_OPERATIONS,
  collection,
  commitOps,
  configureApiClient,
  doc,
  writeBatch,
  type WireOp,
} from './index';

const fetchMock = vi.fn(async () => ({
  ok: true,
  status: 200,
  text: async () => '{"ok":true}',
}));

configureApiClient({
  getToken: async () => 'test-token',
  markRejection: (error) => error,
  baseUrl: 'https://api.test/db',
});

const db = { name: 'db' } as unknown as Parameters<typeof writeBatch>[0];

function createWriteOps(count: number): WireOp[] {
  return Array.from({ length: count }, (_, index) => ({
    op: 'set' as const,
    collection: 'companies',
    id: `company-${index}`,
    data: { name: `Company ${index}` },
  }));
}

/** The write endpoint's own file, found by walking up from wherever the runner was started. */
function endpointSource(): string {
  let dir = process.cwd();
  for (let depth = 0; depth < 6; depth += 1) {
    const candidate = resolve(dir, 'api/_lib/db.ts');
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error('api/_lib/db.ts was not found from the test runner working directory');
}

function sentOps(call: number): WireOp[] {
  const [, init] = fetchMock.mock.calls[call] as unknown as [string, RequestInit];
  return JSON.parse(String(init.body)).ops as WireOp[];
}

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockClear();
});

describe('commitOps', () => {
  it('sends a full batch as one atomic request', async () => {
    vi.stubGlobal('fetch', fetchMock);

    await commitOps(createWriteOps(MAX_WRITE_BATCH_OPERATIONS));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentOps(0)).toHaveLength(MAX_WRITE_BATCH_OPERATIONS);
  });

  it('writes nothing at all when the batch cannot be applied in one transaction', async () => {
    vi.stubGlobal('fetch', fetchMock);

    // One operation past the limit: the old code sent the first 500, then a second request, so a
    // failure on the second left the first half committed. It must now refuse before sending.
    const attempt = commitOps(createWriteOps(MAX_WRITE_BATCH_OPERATIONS + 1));

    await expect(attempt).rejects.toBeInstanceOf(RangeError);
    await expect(commitOps(createWriteOps(MAX_WRITE_BATCH_OPERATIONS + 1))).rejects.toThrow(
      /at most 500 operations; this one has 501/,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends nothing when the request itself fails, so a batch is never half-applied', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 400,
        text: async () => '{"error":"Too many operations in one batch"}',
      })),
    );

    await expect(commitOps(createWriteOps(10))).rejects.toThrow(/Too many operations/);
  });
});

describe('WriteBatch', () => {
  it('keeps an over-limit queue intact and sends nothing', async () => {
    vi.stubGlobal('fetch', fetchMock);
    const batch = writeBatch(db);
    const companies = collection(db, 'workspaces', 'ws-1', 'companies');
    for (let index = 0; index <= MAX_WRITE_BATCH_OPERATIONS; index += 1) {
      batch.set(doc(companies, `company-${index}`), { name: `Company ${index}` });
    }

    await expect(batch.commit()).rejects.toThrow(/at most 500 operations/);

    expect(fetchMock).not.toHaveBeenCalled();
    // Nothing was sent, so the caller still holds the work it can split.
    expect(batch.takeOps()).toHaveLength(MAX_WRITE_BATCH_OPERATIONS + 1);
  });

  it('commits a batch at the limit in a single request', async () => {
    vi.stubGlobal('fetch', fetchMock);
    const batch = writeBatch(db);
    const companies = collection(db, 'workspaces', 'ws-1', 'companies');
    for (let index = 0; index < MAX_WRITE_BATCH_OPERATIONS; index += 1) {
      batch.set(doc(companies, `company-${index}`), { name: `Company ${index}` });
    }

    await batch.commit();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentOps(0)).toHaveLength(MAX_WRITE_BATCH_OPERATIONS);
    expect(batch.takeOps()).toHaveLength(0);
  });
});

describe('write batch contract', () => {
  it('enforces the same ceiling the write endpoint applies in its transaction', () => {
    const server = readFileSync(endpointSource(), 'utf8');
    const refusal = /if \(ops\.length > (\d+)\) throw new DbError\(400, 'Too many operations in one batch'\)/;
    const match = refusal.exec(server);

    expect(match, 'runWrite must refuse oversized batches explicitly').not.toBeNull();
    expect(Number(match?.[1])).toBe(MAX_WRITE_BATCH_OPERATIONS);
  });
});
