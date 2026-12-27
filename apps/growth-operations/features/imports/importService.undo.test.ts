import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The undo has to walk the whole batch.
 *
 * It used to read the first 1,000 `importRows` and then mark the parent batch `undone`, so an
 * import larger than that was reverted in part while the operator was told it was complete. The
 * regression below is the case that used to pass silently: 1,200 rows, where the last 200 were
 * never read.
 *
 * The data layer is the API-backed facade in `@aqar/api-client`, not the Firestore SDK, so this
 * test replaces that module with a small in-memory query engine that answers keyset pages the way
 * the server does: ordered by id, starting after the cursor, at most `limit` rows.
 */
const state = vi.hoisted(() => ({
  rows: [] as Array<{ id: string; data: Record<string, unknown> }>,
  commits: [] as Array<Array<{ path: string; data: Record<string, unknown> }>>,
  pageSizes: [] as number[],
}));

vi.mock('@aqar/api-client', () => {
  class Timestamp {
    constructor(
      readonly seconds: number,
      readonly nanoseconds: number,
    ) {}
    static now() {
      return Timestamp.fromDate(new Date());
    }
    static fromDate(date: Date) {
      return new Timestamp(Math.floor(date.getTime() / 1000), (date.getTime() % 1000) * 1e6);
    }
    static fromMillis(millis: number) {
      return Timestamp.fromDate(new Date(millis));
    }
    toDate() {
      return new Date(this.seconds * 1000 + this.nanoseconds / 1e6);
    }
  }

  type C = { kind: string; field?: string; op?: string; value?: unknown; direction?: string; snapshot?: { id: string } };
  const constraint = (kind: string, extra: Partial<C> = {}): C => ({ kind, ...extra });
  type Ref = { path: string };
  type Queryish = { ref: Ref; constraints: C[] };

  const matches = (row: { id: string; data: Record<string, unknown> }, constraints: C[]) => {
    const filters = constraints.filter((c) => c.kind === 'where');
    return filters.every((f) => row.data[String(f.field)] === f.value);
  };

  return {
    Timestamp,
    configureApiClient: () => {},
    markDataLayerRejection: (error: unknown) => error,
    isDataLayerRejection: () => false,
    callApi: async () => {
      throw new Error('the undo never calls the raw API');
    },
    collection: (_db: unknown, ...names: string[]) => ({ path: names.join('/') }),
    doc: (ref: Ref, id?: string) => ({ path: id ? `${ref.path}/${id}` : ref.path }),
    where: (field: string, op: string, value: unknown) => constraint('where', { field, op, value }),
    orderBy: (field: string, direction: 'asc' | 'desc' = 'asc') => constraint('orderBy', { field, direction }),
    limit: (value: number) => constraint('limit', { value }),
    startAfter: (snapshot: { id: string }) => constraint('startAfter', { snapshot }),
    query: (ref: Ref, ...constraints: C[]): Queryish => ({ ref, constraints }),
    getDocs: async (q: Queryish) => {
      const max = Number(q.constraints.find((c) => c.kind === 'limit')?.value ?? 500);
      const cursor = q.constraints.find((c) => c.kind === 'startAfter')?.snapshot as { id: string } | undefined;
      let rows = state.rows.filter((row) => matches(row, q.constraints)).sort((a, b) => (a.id < b.id ? -1 : 1));
      if (cursor) {
        const at = rows.findIndex((row) => row.id === cursor.id);
        rows = at >= 0 ? rows.slice(at + 1) : [];
      }
      const page = rows.slice(0, max);
      state.pageSizes.push(page.length);
      const docs = page.map((row) => ({ id: row.id, data: () => row.data, exists: () => true }));
      return { docs, size: docs.length, empty: docs.length === 0 };
    },
    getDoc: async (ref: Ref) => ({
      id: ref.path,
      exists: () => true,
      data: () => ({ updatedAt: new Date() }),
    }),
    serverTimestamp: () => '__SERVER_TIMESTAMP__',
    setDoc: async () => {},
    deleteDoc: async () => {},
    writeBatch: () => {
      const updates: Array<{ path: string; data: Record<string, unknown> }> = [];
      return {
        update: (ref: Ref, data: Record<string, unknown>) => {
          updates.push({ path: ref.path, data });
        },
        set: (ref: Ref, data: Record<string, unknown>) => {
          updates.push({ path: ref.path, data });
        },
        delete: (ref: Ref) => {
          updates.push({ path: ref.path, data: {} });
        },
        commit: async () => {
          state.commits.push(updates);
        },
      };
    },
  };
});

const ROWS = 1200;

const batch = (id: string) =>
  ({
    id,
    ownerId: 'w1',
    status: 'completed',
    totalRows: ROWS,
    createdCount: ROWS,
    updatedCount: 0,
    skippedCount: 0,
    errorCount: 0,
    undoneAt: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:05:00Z'),
  }) as unknown as Parameters<typeof import('./importService').undoImportBatch>[2];

describe('undoing an import batch', () => {
  beforeEach(() => {
    state.rows = Array.from({ length: ROWS }, (_, i) => ({
      id: `row-${String(i).padStart(5, '0')}`,
      data: {
        ownerId: 'w1',
        batchId: 'b1',
        rowIndex: i,
        status: 'created',
        companyId: `c-${i}`,
        companyName: `Company ${i}`,
        actionTaken: 'create',
        previousSnapshot: null,
      },
    }));
    state.commits = [];
    state.pageSizes = [];
  });

  it('reverts every row of a batch larger than the old 1,000-row ceiling', async () => {
    const { undoImportBatch } = await import('./importService');
    const result = await undoImportBatch('w1', 'tester', batch('b1'));

    expect(result.softDeleted).toBe(ROWS);

    const touched = new Set(
      state.commits
        .flat()
        .filter((u) => u.path.includes('/companies/'))
        .map((u) => u.path),
    );
    expect(touched.size).toBe(ROWS);
    // The last 200 rows are the ones the old single 1,000-row read never saw.
    expect(touched.has('workspaces/w1/companies/c-1199')).toBe(true);
  });

  it('removes the contact a created row brought with it', async () => {
    // A created company can carry a generated primary contact. Leaving it behind would keep a
    // person visible for a company the undo has just deleted.
    state.rows = [
      {
        id: 'row-00000',
        data: {
          ownerId: 'w1',
          batchId: 'b1',
          rowIndex: 0,
          status: 'created',
          companyId: 'c-0',
          companyName: 'Company 0',
          actionTaken: 'create',
          previousSnapshot: { createdContactId: 'contact-0' },
        },
      },
    ];
    const { undoImportBatch } = await import('./importService');
    await undoImportBatch('w1', 'tester', batch('b1'));

    const writes = state.commits.flat();
    const contact = writes.find((u) => u.path === 'workspaces/w1/contacts/contact-0');
    expect(contact?.data.isDeleted).toBe(true);
    expect(writes.some((u) => u.path === 'workspaces/w1/companies/c-0' && u.data.isDeleted === true)).toBe(true);
    // The API refuses a contact whose company is already deleted, so the company goes last.
    expect(writes.findIndex((u) => u.path.includes('/companies/'))).toBeGreaterThan(writes.findIndex((u) => u.path.includes('/contacts/')));
  });

  it('leaves a row open when the company was edited after the batch', async () => {
    // The company cannot be restored, so the row must stay open. Marking it undone used to hide a
    // rollback that never happened from every later undo.
    state.rows = [
      {
        id: 'row-00000',
        data: {
          ownerId: 'w1',
          batchId: 'b1',
          rowIndex: 0,
          status: 'updated',
          companyId: 'c-0',
          companyName: 'Company 0',
          actionTaken: 'update',
          previousSnapshot: { nameAr: 'قديم', nameEn: 'Old' },
        },
      },
    ];
    const { undoImportBatch } = await import('./importService');
    const result = await undoImportBatch('w1', 'tester', batch('b1'));

    expect(result.skippedModified).toBe(1);
    const writes = state.commits.flat();
    const rowWrite = writes.find((u) => u.path === 'workspaces/w1/importRows/row-00000');
    expect(rowWrite).toBeUndefined();
    // Nothing may claim the company was restored either.
    expect(writes.some((u) => u.path === 'workspaces/w1/companies/c-0')).toBe(false);
  });

  it('does not record the batch as undone when a row could not be restored', async () => {
    // The row is left open (previous test), but the batch used to be stamped undone anyway, so the
    // operator was told the rollback finished while one company still carried the import's edit.
    state.rows = [
      {
        id: 'row-00000',
        data: {
          ownerId: 'w1',
          batchId: 'b1',
          rowIndex: 0,
          status: 'updated',
          companyId: 'c-0',
          companyName: 'Company 0',
          actionTaken: 'update',
          previousSnapshot: { nameAr: 'قديم', nameEn: 'Old' },
        },
      },
    ];
    const { undoImportBatch } = await import('./importService');
    const result = await undoImportBatch('w1', 'tester', batch('b1'));

    expect(result.skippedModified).toBe(1);
    const batchWrite = state.commits.flat().find((u) => u.path.includes('/importBatches/'));
    expect(batchWrite?.data.status).toBeUndefined();
    expect(batchWrite?.data.undoneAt).toBeUndefined();

    const auditWrite = state.commits.flat().find((write) => 'newValues' in write.data);
    // The batch's time separates the import from later edits. Moved here, a second undo would
    // overwrite the edit this one just protected.
    expect(batchWrite).toBeUndefined();

    expect(auditWrite?.data.newValues).toMatchObject({
      status: 'completed',
      undoOutcome: 'partial',
      skippedModified: 1,
    });
  });

  it('puts back the place the import inferred, and leaves it alone for an older snapshot', async () => {
    const row = (id: string, previousSnapshot: Record<string, unknown>) => ({
      id,
      data: { ownerId: 'w1', batchId: 'b1', rowIndex: 0, status: 'updated', companyId: id, actionTaken: 'update', previousSnapshot },
    });
    state.rows = [row('new', { nameAr: 'أ', governorateId: null, cityId: 'city-1', areaId: null }), row('old', { nameAr: 'ب' })];
    const { undoImportBatch } = await import('./importService');
    const result = await undoImportBatch('w1', 'tester', { ...batch('b1'), updatedAt: new Date() });

    expect(result.restored).toBe(2);
    const write = (id: string) => state.commits.flat().find((u) => u.path === `workspaces/w1/companies/${id}`)?.data;
    expect(write('new')).toMatchObject({ governorateId: null, cityId: 'city-1', areaId: null });
    expect(write('old')).not.toHaveProperty('governorateId');
  });

  it('reads the batch in pages that stop when the batch is exhausted', async () => {
    const { undoImportBatch } = await import('./importService');
    await undoImportBatch('w1', 'tester', batch('b1'));
    expect(state.pageSizes).toEqual([500, 500, 200]);
  });

  it('marks the batch undone only after the last page has been written', async () => {
    const { undoImportBatch } = await import('./importService');
    await undoImportBatch('w1', 'tester', batch('b1'));

    const final = state.commits[state.commits.length - 1] ?? [];
    const batchWrite = final.find((u) => u.path.includes('/importBatches/'));
    expect(batchWrite?.data.status).toBe('undone');

    // Nothing before the final commit may claim the batch is undone.
    const early = state.commits
      .slice(0, -1)
      .flat()
      .filter((u) => u.path.includes('/importBatches/'));
    expect(early).toEqual([]);
  });
});
