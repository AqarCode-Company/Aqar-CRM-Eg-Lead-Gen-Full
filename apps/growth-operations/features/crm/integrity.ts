/**
 * The rules that stop a write from destroying data it was not asked to touch.
 *
 * Every helper here is pure so a regression test can drive it directly. Each one exists because
 * a review found the matching defect in the data layer: a company pointer cleared by an unrelated
 * activity, a contact date moved backwards by a backdated log, a reference id that could not be
 * resolved written back as null, and dashboard totals that added different currencies together.
 */

/** The fields of a pending activity that can carry a company's next action. */
export interface PendingActivityPointer {
  summary: string | null;
  nextStep: string | null;
  dueAt: Date | null;
  occurredAt: Date | null;
}

export interface NextActionPointer {
  nextAction: string | null;
  nextActionDueAt: Date | null;
}

const NEXT_ACTION_LIMIT = 300;

function toMillis(value: Date | null | undefined): number {
  return value ? value.getTime() : Number.POSITIVE_INFINITY;
}

/**
 * The next action a company should carry once one of its follow-ups is completed.
 *
 * A completed activity only ever spoke for itself. Writing its own (absent) next step to the
 * company erased the pointer a different, still-open activity had set, so the company lost the
 * reminder that was genuinely pending. The remaining open activities are the source of truth;
 * a newly scheduled follow-up, when there is one, wins because it is the newest instruction.
 */
export function nextActionAfterCompletion(
  remaining: readonly PendingActivityPointer[],
  scheduled: { summary: string; dueAt: Date } | null | undefined,
): NextActionPointer {
  if (scheduled) {
    return {
      nextAction: scheduled.summary.slice(0, NEXT_ACTION_LIMIT),
      nextActionDueAt: scheduled.dueAt,
    };
  }

  let best: PendingActivityPointer | null = null;
  for (const candidate of remaining) {
    const text = (candidate.nextStep ?? candidate.summary ?? '').trim();
    if (!text) continue;
    if (!best) {
      best = candidate;
      continue;
    }
    const candidateDue = toMillis(candidate.dueAt ?? candidate.occurredAt);
    const bestDue = toMillis(best.dueAt ?? best.occurredAt);
    if (candidateDue < bestDue) best = candidate;
  }

  if (!best) return { nextAction: null, nextActionDueAt: null };
  const text = (best.nextStep ?? best.summary ?? '').trim();
  return {
    nextAction: text.slice(0, NEXT_ACTION_LIMIT),
    nextActionDueAt: best.dueAt ?? null,
  };
}

/**
 * The later of the stored contact date and the one an activity reports.
 *
 * `lastContactAt` was written as the activity's own timestamp, so logging a call from the 1st on
 * a company last contacted on the 20th moved the date backwards and the company then showed up in
 * the "no contact in N days" filter it had just been taken out of.
 */
export function laterContactAt(stored: Date | null | undefined, candidate: Date): Date {
  if (!stored) return candidate;
  return stored.getTime() >= candidate.getTime() ? stored : candidate;
}

/** Reference fields on a company that point at rows in the reference bundle. */
export const COMPANY_REFERENCE_FIELDS = [
  'sectorId',
  'countryId',
  'governorateId',
  'cityId',
  'areaId',
] as const;

export type CompanyReferenceField = (typeof COMPANY_REFERENCE_FIELDS)[number];

export interface ReferenceIdSets {
  sectorId: ReadonlySet<string>;
  countryId: ReadonlySet<string>;
  governorateId: ReadonlySet<string>;
  cityId: ReadonlySet<string>;
  areaId: ReadonlySet<string>;
}

function isEmptyId(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

/**
 * Keep a stored reference id when the form could not resolve it.
 *
 * The edit form writes a diff against the stored record, which protects a field the user never
 * touched only while the two values match. An id the client could not resolve came back as null,
 * which differs from the stored id, so the diff saw a deliberate clear and deleted a real
 * reference. An id that is absent from the bundle was never on screen to be cleared, so it is
 * carried forward untouched; a clear only reaches the database when the id was there to clear.
 */
export function preserveUnresolvedReferences<T extends Partial<Record<CompanyReferenceField, unknown>>>(
  next: T,
  prev: Partial<Record<CompanyReferenceField, unknown>>,
  known: ReferenceIdSets,
): T {
  for (const field of COMPANY_REFERENCE_FIELDS) {
    const stored = prev[field];
    if (typeof stored !== 'string' || stored === '') continue;
    if (!isEmptyId(next[field])) continue;
    if (known[field].has(stored)) continue;
    next[field] = stored as T[CompanyReferenceField];
  }
  return next;
}

export interface CurrencyCountRow {
  currency: string | null;
  count: number;
}

/**
 * The currency the dashboard's single headline totals are labelled with.
 *
 * The aggregate returns one row per stage, sector and currency, and the totals used to add every
 * row's value whatever its currency: EGP and SAR were summed into one number under one label.
 * Totals are now computed for this currency alone, so the label states what the number is.
 */
export function pickPrimaryCurrency(rows: readonly CurrencyCountRow[], fallback = 'EGP'): string {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!row.currency) continue;
    counts.set(row.currency, (counts.get(row.currency) ?? 0) + (Number.isFinite(row.count) ? row.count : 0));
  }
  let primary = fallback;
  let hits = 0;
  for (const [currency, count] of counts) {
    if (count > hits) {
      hits = count;
      primary = currency;
    }
  }
  return primary;
}

/**
 * Dashboard requests are shared only between callers that ask for the same thing.
 *
 * The in-flight key was owner and locale only, so a request made without reference data was
 * handed to a caller that had loaded it, and that caller rendered region labels and stage order
 * from a bundle it never received.
 */
export function dashboardRequestKey(ownerId: string, locale: string, hasReferences: boolean): string {
  return `${ownerId}:${locale}:${hasReferences ? 'refs' : 'norefs'}`;
}

/**
 * The workspace fields written when a workspace is created for the first time.
 *
 * The seeder used to invent an owner name from the email address when the caller had none, and a
 * second initializer racing the first wrote that invention over the real display name Settings had
 * just stored. An absent name is written as empty, and every reader falls back on its own.
 */
export function workspaceCreateFields(params: {
  ownerId: string;
  ownerEmail: string;
  ownerName: string;
}): {
  ownerId: string;
  ownerEmail: string;
  ownerName: string;
  locale: 'ar';
  timezone: string;
  pageSize: number;
  seededVersion: number;
} {
  return {
    ownerId: params.ownerId,
    ownerEmail: params.ownerEmail,
    ownerName: params.ownerName.trim(),
    locale: 'ar',
    timezone: 'Africa/Cairo',
    pageSize: 50,
    seededVersion: 0,
  };
}
