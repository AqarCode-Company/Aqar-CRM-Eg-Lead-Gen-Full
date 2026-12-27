import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getDocs: vi.fn(),
  writes: [] as Array<{ collectionName: string; id: string; data: Record<string, unknown> }>,
  nextId: 0,
}));

vi.mock('@aqar/api-client', () => ({
  collection: (_db: unknown, ...path: string[]) => ({
    path: path.join('/'),
    collectionName: path[path.length - 1],
  }),
  doc: (ref: { collectionName: string }, id: string) => ({ collectionName: ref.collectionName, id }),
  getDocs: (...args: unknown[]) => mocks.getDocs(...args),
  limit: (value: number) => ({ kind: 'limit', value }),
  orderBy: (field: string, direction: 'asc' | 'desc') => ({ kind: 'orderBy', field, direction }),
  query: (collection: unknown, ...constraints: unknown[]) => ({ collection, constraints }),
  serverTimestamp: () => '__SERVER_TIMESTAMP__',
  startAfter: (snapshot: { id: string }) => ({ kind: 'startAfter', snapshot }),
  writeBatch: () => {
    const pending: typeof mocks.writes = [];
    return {
      set: (ref: { collectionName: string; id: string }, data: Record<string, unknown>) => {
        pending.push({ collectionName: ref.collectionName, id: ref.id, data });
      },
      update: (ref: { collectionName: string; id: string }, data: Record<string, unknown>) => {
        pending.push({ collectionName: ref.collectionName, id: ref.id, data });
      },
      commit: async () => { mocks.writes.push(...pending); },
    };
  },
}));

vi.mock('@aqar/shared-utils', () => ({
  normalizeArabicText: (value: string) => value.normalize('NFKC').trim().toLowerCase(),
}));
vi.mock('./competitorAudit', () => ({ enqueueCompetitorAudit: () => {} }));
vi.mock('./firestoreHelpers', () => ({ makeId: () => `generated-${++mocks.nextId}` }));
const parseCell = vi.hoisted(() => vi.fn(() => ({ state: 'unknown', note: null })));
vi.mock('./competitorImport', () => ({
  parseCapabilityCell: parseCell,
  parsePublishedPrice: () => ({ rawText: null, amountMin: null, amountMax: null, currency: 'EGP', billingPeriod: null }),
}));

const { commitCompetitorImport } = await import('./competitorImportService');

function snapshot(id: string, data: Record<string, unknown>) {
  return { id, data: () => data };
}

afterEach(() => {
  mocks.getDocs.mockReset();
  mocks.writes.length = 0;
  mocks.nextId = 0;
  parseCell.mockReset();
  parseCell.mockReturnValue({ state: 'unknown', note: null });
});

describe('competitor import workspace lookups', () => {
  it('finds competitors and evidence URLs beyond the first 500 records', async () => {
    const competitorFirstPage = Array.from({ length: 500 }, (_, index) =>
      snapshot(index === 499 ? 'competitor-page-1-last' : `competitor-${index}`, {
        normalizedName: `existing-${index}`,
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    );
    const evidenceFirstPage = Array.from({ length: 500 }, (_, index) =>
      snapshot(index === 499 ? 'evidence-page-1-last' : `evidence-${index}`, {
        url: `https://example.com/source-${index}`,
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    );

    mocks.getDocs.mockImplementation(async (request: {
      collection: { collectionName: string };
      constraints: Array<{ kind: string; snapshot?: { id: string } }>;
    }) => {
      const name = request.collection.collectionName;
      const cursor = request.constraints.find((constraint) => constraint.kind === 'startAfter')?.snapshot;
      if (name === 'competitors') {
        if (!cursor) return { docs: competitorFirstPage };
        if (cursor.id === 'competitor-page-1-last') {
          return { docs: [snapshot('late-competitor', {
            normalizedName: 'existing after 500',
            createdAt: '2026-01-02T00:00:00.000Z',
          })] };
        }
      }
      if (name === 'evidenceSources') {
        if (!cursor) return { docs: evidenceFirstPage };
        if (cursor.id === 'evidence-page-1-last') {
          return { docs: [snapshot('late-evidence', {
            url: 'https://example.com/already-known',
            createdAt: '2026-01-02T00:00:00.000Z',
          })] };
        }
      }
      return { docs: [] };
    });

    const result = await commitCompetitorImport('workspace-1', [
      {
        displayName: 'Existing after 500',
        nameAr: 'Existing after 500',
        competitorType: 'agency',
      },
      {
        displayName: 'New competitor',
        nameAr: 'New competitor',
        competitorType: 'agency',
        sourceUrl: 'https://example.com/already-known',
      },
    ] as never, 'tester');

    expect(result.skipped).toBe(1);
    expect(result.created).toBe(1);
    expect(mocks.getDocs).toHaveBeenCalledTimes(4);
    expect(mocks.writes.some((write) => write.collectionName === 'evidenceSources')).toBe(false);
    expect(mocks.writes).toContainEqual(expect.objectContaining({
      collectionName: 'competitorEvidenceLinks',
      data: expect.objectContaining({ sourceId: 'late-evidence' }),
    }));
  });
});

describe('evidence links written by an import', () => {
  it('links the row source to the capability it recorded, not only to the competitor', async () => {
    mocks.getDocs.mockResolvedValue({ docs: [] });
    parseCell.mockReturnValue({ state: 'no', note: null });

    const result = await commitCompetitorImport('workspace-1', [
      {
        displayName: 'Imported builder',
        nameAr: 'Imported builder',
        competitorType: 'agency',
        sourceUrl: 'https://example.com/imported-builder',
        onlinePayment: 'no',
      },
    ] as never, 'tester');

    expect(result.created).toBe(1);
    const service = mocks.writes.find((write) => write.collectionName === 'competitorServices');
    expect(service).toBeTruthy();
    expect(mocks.writes).toContainEqual(expect.objectContaining({
      collectionName: 'competitorEvidenceLinks',
      data: expect.objectContaining({ entityType: 'service', entityId: service?.id, capabilityKey: 'onlinePayment' }),
    }));
  });
});

/**
 * The API refuses a write that names a column the table does not have, and one refused operation
 * takes the whole batch with it. `updatedAt` on these rows made every imported row fail.
 */
describe('the import history rows', () => {
  it('name only columns crm.import_rows has', async () => {
    mocks.getDocs.mockResolvedValue({ docs: [] });
    const row = { displayName: 'Imported twice', nameAr: 'Imported twice', competitorType: 'agency' };
    await commitCompetitorImport('workspace-1', [row, row] as never, 'tester', {
      source: { fileName: 'list.csv', fileHash: 'hash' },
    });

    const history = mocks.writes.filter((write) => write.collectionName === 'importRows');
    expect(history.map((write) => write.data.status)).toEqual(['created', 'skipped']);
    const columns = [
      'ownerId', 'batchId', 'rowIndex', 'status', 'companyId', 'companyName', 'actionTaken',
      'previousSnapshot', 'errorMessage', 'warningMessage', 'entityType', 'createdAt',
    ];
    for (const write of history) expect(Object.keys(write.data).filter((key) => !columns.includes(key))).toEqual([]);
  });
});
