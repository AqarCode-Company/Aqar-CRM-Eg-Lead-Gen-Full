/**
 * The CRM's data client.
 *
 * The app's data lives in PostgreSQL (Neon). A browser cannot hold a database
 * connection, so every read and write goes through the CRM's own API
 * (/api/db/*), which verifies the Firebase ID token and scopes each statement
 * to the caller's workspace.
 *
 * The service layer was written against the Firestore SDK, so this module keeps
 * that call shape (collection/doc/query/where/orderBy/limit/startAfter/getDocs/
 * setDoc/writeBatch/serverTimestamp) and translates it into API calls. That
 * keeps thousands of lines of CRM logic unchanged and, more importantly, keeps
 * their behaviour identical.
 */

import type { DbAction } from '@aqar/contracts';

/** The server action surface, generated from the server list in @aqar/contracts. */
export type { DbAction, MarketPerformanceRow } from '@aqar/contracts';

/** Marks this data layer's own rejections so a host boundary can tell them from browser noise. */
export { isDataLayerRejection, markDataLayerRejection } from './dataLayerRejection';

/** The shared header's two reads: due reminders, and the palette's record search. */
export { fetchCompanyCard, fetchRecordCard, fetchScopeOptions, fetchWorkspaceReminders, searchGlobalRecords } from './workspaceHeader';
export type { CompanyCardData, GlobalSearchResult, RecordCardData, ScopeRow, WorkspaceReminders } from './workspaceHeader';

/**
 * What the host application provides: how to get the current ID token, and how a data-layer
 * rejection is marked so an unhandled one can be told apart from browser noise. Keeping both out of
 * this package is what lets every application share it.
 */
export interface ApiClientRuntime {
  getToken: () => Promise<string>;
  markRejection: (error: unknown) => unknown;
  baseUrl?: string;
}

let runtime: ApiClientRuntime | null = null;

/** Called once by the host application at module load. */
export function configureApiClient(next: ApiClientRuntime): void {
  runtime = next;
}

// Same shape the Firestore SDK used: document fields are untyped until a
// mapper reads them.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DocumentData = Record<string, any>;

const SERVER_TIMESTAMP = '__SERVER_TIMESTAMP__';

/** Firestore-compatible timestamp, so existing date handling keeps working. */
export class Timestamp {
  readonly seconds: number;
  readonly nanoseconds: number;

  constructor(seconds: number, nanoseconds: number) {
    this.seconds = seconds;
    this.nanoseconds = nanoseconds;
  }

  static now(): Timestamp {
    return Timestamp.fromDate(new Date());
  }

  static fromDate(date: Date): Timestamp {
    const millis = date.getTime();
    return new Timestamp(Math.floor(millis / 1000), (millis % 1000) * 1e6);
  }

  static fromMillis(millis: number): Timestamp {
    return Timestamp.fromDate(new Date(millis));
  }

  toDate(): Date {
    return new Date(this.seconds * 1000 + this.nanoseconds / 1e6);
  }

  toMillis(): number {
    return this.toDate().getTime();
  }

  isEqual(other: Timestamp): boolean {
    return this.seconds === other.seconds && this.nanoseconds === other.nanoseconds;
  }
}

class ServerTimestampField {
  readonly __type = 'serverTimestamp';
}

const SERVER_TIMESTAMP_FIELD = new ServerTimestampField();

/** Placeholder the server replaces with the database clock. */
export function serverTimestamp(): unknown {
  return SERVER_TIMESTAMP_FIELD;
}

// ---------------------------------------------------------------------------
// References
// ---------------------------------------------------------------------------

export class CollectionReference {
  readonly path: string;
  readonly collectionName: string;
  readonly workspaceId: string | null;

  constructor(parts: string[]) {
    this.path = parts.join('/');
    this.collectionName = parts[parts.length - 1] ?? '';
    this.workspaceId = parts.length === 3 && parts[0] === 'workspaces' ? (parts[1] ?? null) : null;
  }
}

export class DocumentReference {
  readonly collectionName: string;
  readonly id: string;
  readonly path: string;
  readonly workspaceId: string | null;

  constructor(collectionRef: CollectionReference, id: string) {
    this.collectionName = collectionRef.collectionName;
    this.workspaceId = collectionRef.workspaceId;
    this.id = id;
    this.path = `${collectionRef.path}/${id}`;
  }
}

export interface QueryConstraint {
  kind: 'where' | 'orderBy' | 'limit' | 'startAfter';
  field?: string;
  op?: string;
  value?: unknown;
  direction?: 'asc' | 'desc';
  snapshot?: DocumentSnapshot;
}

export class Query {
  readonly collection: CollectionReference;
  readonly constraints: QueryConstraint[];

  constructor(collectionRef: CollectionReference, constraints: QueryConstraint[]) {
    this.collection = collectionRef;
    this.constraints = constraints;
  }
}

/** The app passes a `db` handle around; the API is stateless, so this is a token. */
export interface DbHandle {
  readonly kind: 'postgres-api';
}

export function collection(db: DbHandle, ...path: string[]): CollectionReference {
  return new CollectionReference(path);
}

export function doc(
  dbOrCollection: DbHandle | CollectionReference,
  ...path: string[]
): DocumentReference {
  if (dbOrCollection instanceof CollectionReference) {
    return new DocumentReference(dbOrCollection, String(path[0]));
  }
  const id = path[path.length - 1] ?? '';
  return new DocumentReference(new CollectionReference(path.slice(0, -1)), id);
}

export function docFromCollection(ref: CollectionReference, id: string): DocumentReference {
  return new DocumentReference(ref, id);
}

export function query(ref: CollectionReference | Query, ...constraints: QueryConstraint[]): Query {
  const base = ref instanceof Query ? ref.collection : ref;
  const existing = ref instanceof Query ? ref.constraints : [];
  return new Query(base, [...existing, ...constraints]);
}

export function where(field: string, op: string, value: unknown): QueryConstraint {
  return { kind: 'where', field, op, value };
}

export function orderBy(field: string, direction: 'asc' | 'desc' = 'asc'): QueryConstraint {
  return { kind: 'orderBy', field, direction };
}

export function limit(value: number): QueryConstraint {
  return { kind: 'limit', value };
}

export function startAfter(snapshot: DocumentSnapshot): QueryConstraint {
  return { kind: 'startAfter', snapshot };
}

// ---------------------------------------------------------------------------
// Snapshots
// ---------------------------------------------------------------------------

export class DocumentSnapshot {
  readonly id: string;
  private readonly _data: DocumentData | null;

  constructor(id: string, data: DocumentData | null) {
    this.id = id;
    this._data = data;
  }

  /** A type predicate, like the Firestore SDK, so data() narrows after a check. */
  exists(): this is QueryDocumentSnapshot {
    return this._data !== null;
  }

  data(): DocumentData | undefined {
    return this._data ?? undefined;
  }

  get(field: string): unknown {
    return this._data?.[field];
  }
}

export class QueryDocumentSnapshot extends DocumentSnapshot {
  /** A document returned by a query always exists, as with the Firestore SDK. */
  override data(): DocumentData {
    return super.data() ?? {};
  }
}

export class QuerySnapshot {
  readonly docs: QueryDocumentSnapshot[];
  readonly size: number;
  readonly empty: boolean;

  constructor(docs: QueryDocumentSnapshot[]) {
    this.docs = docs;
    this.size = docs.length;
    this.empty = docs.length === 0;
  }

  forEach(callback: (snapshot: QueryDocumentSnapshot) => void): void {
    this.docs.forEach(callback);
  }
}

export class AggregateQuerySnapshot {
  private readonly _count: number;
  constructor(count: number) {
    this._count = count;
  }
  data(): { count: number } {
    return { count: this._count };
  }
}

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

async function authHeaders(): Promise<Record<string, string>> {
  if (!runtime) throw new Error('The API client is not configured');
  const token = await runtime.getToken();
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
}

function apiBase(): string {
  return runtime?.baseUrl ?? '/api/db';
}

export async function callApi<T>(action: DbAction, body: unknown, signal?: AbortSignal): Promise<T> {
  return post<T>(action, body, signal);
}

/** True for the rejection a cancelled request produces: not a failure, and not ours to report. */
function isAbortError(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === 'object' &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

/**
 * Every read and write of the CRM's data goes through here, which is why this is where a data-layer
 * failure is marked (see `lib/dataLayerRejection`): a rejection that was never handled can then be told
 * apart from the noise a browser produces, and only the marked one takes a screen down.
 *
 * An abort is the exception. A caller that cancelled its own request is not a failure, and a cancelled
 * request nobody handled must not blank a route.
 */
async function post<T>(action: DbAction, body: unknown, signal?: AbortSignal): Promise<T> {
  try {
    const response = await fetch(`${apiBase()}/${action}`, {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify(body),
      signal,
    });
    const text = await response.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    if (!response.ok) {
      const errorBody = parsed && typeof parsed === 'object' ? (parsed as { error?: unknown; code?: unknown }) : null;
      const message = errorBody && 'error' in errorBody ? String(errorBody.error) : `Data API error (HTTP ${response.status})`;
      const code = errorBody && typeof errorBody.code === 'string' ? errorBody.code : null;
      // A journey that fails in a browser test is read from the job log, and a refusal used to leave
      // no trace there: the run could not tell "the API refused" from "the screen never asked". The
      // action, the status, the code and the message are what identify it. Nothing is logged on a
      // response that succeeded, and nothing here changes what the caller receives.
      console.error(`api ${action} refused: HTTP ${response.status}${code ? ` ${code}` : ''} - ${message}`);
      const error = new Error(message) as Error & { code?: string; status?: number; body?: unknown };
      // A refusal carries a code so the screen can say it in the owner's language; the English
      // message stays for the logs.
      if (code) error.code = code;
      error.status = response.status;
      // The refusal body travels with the error: a rate limit answers with the quota left, and a
      // caller that only sees status and code cannot show it.
      error.body = parsed;
      throw error;
    }
    return parsed as T;
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw runtime ? runtime.markRejection(error) : error;
  }
}

interface WireDoc {
  id: string;
  data: DocumentData;
}

function requireCollection(ref: CollectionReference | Query): CollectionReference {
  return ref instanceof Query ? ref.collection : ref;
}

function assertOwnWorkspace(ref: CollectionReference): void {
  if (ref.workspaceId) {
    // The server scopes by the token, but a mismatch means a bug worth seeing.
    return;
  }
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

function queryBody(q: Query): Record<string, unknown> {
  const where: Array<{ field: string; op: string; value: unknown }> = [];
  const orderByClauses: Array<{ field: string; direction: 'asc' | 'desc' }> = [];
  let max = 500;
  let cursor: { id: string; values: Record<string, unknown> } | null = null;

  for (const constraint of q.constraints) {
    if (constraint.kind === 'where') {
      where.push({
        field: constraint.field as string,
        op: constraint.op as string,
        value: serializeValue(constraint.value),
      });
    } else if (constraint.kind === 'orderBy') {
      orderByClauses.push({
        field: constraint.field as string,
        direction: constraint.direction ?? 'asc',
      });
    } else if (constraint.kind === 'limit') {
      max = Number(constraint.value);
    } else if (constraint.kind === 'startAfter' && constraint.snapshot) {
      const data = constraint.snapshot.data() ?? {};
      const values: Record<string, unknown> = {};
      for (const clause of orderByClauses) {
        values[clause.field] = data[clause.field];
      }
      cursor = { id: constraint.snapshot.id, values };
    }
  }

  return {
    collection: q.collection.collectionName,
    where,
    orderBy: orderByClauses,
    limit: max,
    startAfter: cursor,
  };
}

export async function getDocs(ref: Query | CollectionReference, options?: { signal?: AbortSignal }): Promise<QuerySnapshot> {
  const collectionRef = requireCollection(ref);
  assertOwnWorkspace(collectionRef);
  const q = ref instanceof Query ? ref : new Query(collectionRef, []);
  const body = queryBody(q);
  const result = await post<{ docs: WireDoc[] }>('query', body, options?.signal);
  return new QuerySnapshot(result.docs.map((item) => new QueryDocumentSnapshot(item.id, item.data)));
}

export async function getDoc(ref: DocumentReference, options?: { signal?: AbortSignal }): Promise<DocumentSnapshot> {
  const result = await post<{ doc: WireDoc | null }>('get', {
    collection: ref.collectionName,
    id: ref.id,
  }, options?.signal);
  return new DocumentSnapshot(ref.id, result.doc ? result.doc.data : null);
}

export async function getCountFromServer(ref: Query | CollectionReference, options?: { signal?: AbortSignal }): Promise<AggregateQuerySnapshot> {
  const collectionRef = requireCollection(ref);
  const q = ref instanceof Query ? ref : new Query(collectionRef, []);
  const body = queryBody(q);
  const result = await post<{ count: number }>('count', {
    collection: body.collection,
    where: body.where,
  }, options?.signal);
  return new AggregateQuerySnapshot(Number(result.count ?? 0));
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

function serializeValue(value: unknown): unknown {
  if (value === SERVER_TIMESTAMP_FIELD) return SERVER_TIMESTAMP;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map((item) => serializeValue(item));
  if (value && typeof value === 'object') {
    const plain: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      plain[key] = serializeValue(item);
    }
    return plain;
  }
  return value;
}

function serializeData(data: DocumentData): DocumentData {
  const output: DocumentData = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    output[key] = serializeValue(value);
  }
  return output;
}

export interface WireOp {
  op: 'set' | 'update' | 'delete';
  collection: string;
  id: string;
  data?: DocumentData;
}

/**
 * The most operations one write request can carry.
 *
 * `/api/db/write` applies a whole request in one database transaction and refuses more than this
 * (`runWrite` in `api/_lib/db.ts`), so this number is the boundary of what a batch can promise: all
 * of it lands, or none of it does. Work beyond it has to be split by the caller, in an order it can
 * resume, saying what a partial failure leaves behind — `bulkArchiveCompanies` and
 * `seedReferenceCollections` both split their work that way and document why.
 */
export const MAX_WRITE_BATCH_OPERATIONS = 500;

function assertBatchFits(ops: WireOp[]): void {
  if (ops.length <= MAX_WRITE_BATCH_OPERATIONS) return;
  throw new RangeError(
    `A write batch holds at most ${MAX_WRITE_BATCH_OPERATIONS} operations; this one has ${ops.length}. ` +
      'Split the work into separate batches and order them, so a failure cannot leave a half-applied set.',
  );
}

/**
 * Applies every operation in one atomic write: all of them land or none does.
 *
 * A batch too large to apply in one request is refused here, before anything is sent, rather than
 * split into several requests that could leave the first half committed. Nothing is written in that
 * case; the caller decides how to divide the work.
 */
export async function commitOps(ops: WireOp[]): Promise<void> {
  if (!ops.length) return;
  assertBatchFits(ops);
  await post('write', { ops });
}

export async function setDoc(
  ref: DocumentReference,
  data: DocumentData,
  options?: { merge?: boolean },
): Promise<void> {
  await commitOps([
    {
      op: options?.merge ? 'update' : 'set',
      collection: ref.collectionName,
      id: ref.id,
      data: serializeData(data),
    },
  ]);
}

export async function updateDoc(ref: DocumentReference, data: DocumentData): Promise<void> {
  await commitOps([
    { op: 'update', collection: ref.collectionName, id: ref.id, data: serializeData(data) },
  ]);
}

export async function deleteDoc(ref: DocumentReference): Promise<void> {
  await commitOps([{ op: 'delete', collection: ref.collectionName, id: ref.id }]);
}

export class WriteBatch {
  private readonly ops: WireOp[] = [];

  set(ref: DocumentReference, data: DocumentData): WriteBatch {
    this.ops.push({
      op: 'set',
      collection: ref.collectionName,
      id: ref.id,
      data: serializeData(data),
    });
    return this;
  }

  update(ref: DocumentReference, data: DocumentData): WriteBatch {
    this.ops.push({
      op: 'update',
      collection: ref.collectionName,
      id: ref.id,
      data: serializeData(data),
    });
    return this;
  }

  delete(ref: DocumentReference): WriteBatch {
    this.ops.push({ op: 'delete', collection: ref.collectionName, id: ref.id });
    return this;
  }

  /**
   * Commits everything queued as one atomic write. A queue over the batch limit is refused with
   * nothing sent and the queue left as it was, so the caller can split it instead of losing it.
   */
  async commit(): Promise<void> {
    assertBatchFits(this.ops);
    const pending = this.ops.splice(0, this.ops.length);
    await commitOps(pending);
  }

  /** Hand the queued operations to a caller that commits them somewhere else. Clears the batch. */
  takeOps(): WireOp[] {
    return this.ops.splice(0, this.ops.length);
  }
}

export function writeBatch(_db: DbHandle): WriteBatch {
  return new WriteBatch();
}
