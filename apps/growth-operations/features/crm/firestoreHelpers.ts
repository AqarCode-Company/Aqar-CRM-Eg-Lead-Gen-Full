import {
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  Timestamp,
  type CollectionReference,
  type DocumentSnapshot,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from '@aqar/api-client';

export function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (value instanceof Timestamp) return value.toDate();
  if (typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate();
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

export function sanitizeMapForFirestore(
  input: Record<string, unknown> | null | undefined,
  maxKeys = 35,
): Record<string, unknown> | null {
  if (!input) return null;
  const result: Record<string, unknown> = {};
  const entries = Object.entries(input).slice(0, maxKeys);
  for (const [key, val] of entries) {
    if (val === undefined) continue;
    if (key.toLowerCase().includes('token') || key.toLowerCase().includes('password') || key.toLowerCase().includes('secret')) {
      continue;
    }
    if (val instanceof Date) {
      result[key] = Timestamp.fromDate(val);
    } else if (
      val === null ||
      typeof val === 'string' ||
      typeof val === 'number' ||
      typeof val === 'boolean' ||
      val instanceof Timestamp
    ) {
      result[key] = typeof val === 'string' ? val.slice(0, 400) : val;
    } else if (Array.isArray(val)) {
      result[key] = val.slice(0, 20).map((item) => (typeof item === 'string' ? item.slice(0, 100) : String(item)));
    } else {
      result[key] = String(val).slice(0, 200);
    }
  }
  return result;
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Read every row of a collection, not the first page of it.
 *
 * A capped read is not the collection. The reference bundle is the label source for the whole
 * CRM, and Settings can create a 101st source, sector or tag; a single `limit(n)` read returned n
 * rows, called that complete, and the extra rows existed in the database while never reaching the
 * screen. The server orders by id and pages continue from the last row read until a short page
 * comes back.
 */
export const WHOLE_COLLECTION_PAGE_SIZE = 500;

export async function readWholeCollection(
  ref: CollectionReference,
  options?: { signal?: AbortSignal },
): Promise<{ docs: QueryDocumentSnapshot[] }> {
  const docs: QueryDocumentSnapshot[] = [];
  let cursor: DocumentSnapshot | null = null;
  for (;;) {
    const page: QuerySnapshot = cursor
      ? await getDocs(
          query(ref, orderBy('id', 'asc'), limit(WHOLE_COLLECTION_PAGE_SIZE), startAfter(cursor)),
          options,
        )
      : await getDocs(query(ref, orderBy('id', 'asc'), limit(WHOLE_COLLECTION_PAGE_SIZE)), options);
    docs.push(...page.docs);
    if (page.docs.length < WHOLE_COLLECTION_PAGE_SIZE) break;
    const last = page.docs[page.docs.length - 1];
    if (!last) break;
    cursor = last;
  }
  return { docs };
}
