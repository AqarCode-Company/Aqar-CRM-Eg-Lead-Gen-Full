import { afterEach, describe, expect, it, vi } from 'vitest';

const callApi = vi.hoisted(() => vi.fn());
const batch = vi.hoisted(() => ({ set: vi.fn(), update: vi.fn(), delete: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) }));

vi.mock('@aqar/api-client', () => ({
  callApi: (...args: unknown[]) => callApi(...args),
  collection: (...args: unknown[]) => args,
  doc: (...args: unknown[]) => args,
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  limit: vi.fn(),
  orderBy: vi.fn(),
  query: vi.fn(),
  serverTimestamp: () => 'server-time',
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  where: vi.fn(),
  writeBatch: () => batch,
}));
vi.mock('./competitorAudit', () => ({ enqueueCompetitorAudit: () => {} }));
vi.mock('./firestoreHelpers', () => ({ makeId: () => 'generated-id', toDate: () => null }));
vi.mock('@aqar/shared-utils', () => ({
  normalizeArabicText: (value: string) => value.normalize('NFKC').trim().toLowerCase(),
}));

const { listCompetitors, createFindings } = await import('./competitorService');

function wireCompetitor(id: string) {
  return {
    id,
    data: {
      ownerId: 'workspace-1',
      displayName: id,
      normalizedName: id.toLowerCase(),
      competitorType: 'agency',
      classification: 'direct',
      status: 'active',
      isDeleted: false,
    },
  };
}

afterEach(() => {
  callApi.mockReset();
  batch.set.mockReset();
  batch.commit.mockReset();
  batch.commit.mockResolvedValue(undefined);
});

describe('listCompetitors compatibility pagination', () => {
  it('passes filters to PostgreSQL and walks every matching page', async () => {
    callApi
      .mockResolvedValueOnce({
        items: Array.from({ length: 100 }, (_, index) => wireCompetitor(`match-${index}`)),
        totalCount: 150,
        page: 1,
        pageSize: 100,
        hasMore: true,
      })
      .mockResolvedValueOnce({
        items: Array.from({ length: 50 }, (_, index) => wireCompetitor(`match-${index + 100}`)),
        totalCount: 150,
        page: 2,
        pageSize: 100,
        hasMore: false,
      });

    const result = await listCompetitors('workspace-1', {
      search: 'match after 500',
      status: 'active',
      competitorType: 'agency',
      maxRows: 200,
    });

    expect(result).toHaveLength(150);
    expect(callApi).toHaveBeenCalledTimes(2);
    expect(callApi).toHaveBeenNthCalledWith(1, 'competitors-page', expect.objectContaining({
      ownerId: 'workspace-1',
      filters: { search: 'match after 500', status: 'active', competitorType: 'agency', city: '', place: '', market: '' },
      page: 1,
      pageSize: 100,
    }));
    expect(callApi).toHaveBeenNthCalledWith(2, 'competitors-page', expect.objectContaining({
      page: 2,
      pageSize: 100,
    }));
  });
});


describe('createFindings evidence persistence', () => {
  it('writes detected source IDs into the persisted finding record', async () => {
    await createFindings('workspace-1', [{
      kind: 'gap',
      title: 'Online payment need',
      detail: 'Recorded from a customer interview.',
      confidence: 'high',
      evidenceSourceIds: ['evidence-42', 'evidence-43'],
    }], 'reviewer');

    expect(batch.set).toHaveBeenCalledTimes(1);
    expect(batch.set.mock.calls[0]?.[1]).toEqual(expect.objectContaining({
      ownerId: 'workspace-1',
      evidenceSourceIds: ['evidence-42', 'evidence-43'],
      status: 'new',
    }));
    expect(batch.commit).toHaveBeenCalledOnce();
  });
});
