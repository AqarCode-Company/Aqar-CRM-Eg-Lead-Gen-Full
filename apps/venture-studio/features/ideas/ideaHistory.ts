/**
 * One idea's audit history, read back from `crm.audit_logs`.
 *
 * The server decides what a record's history is; this file only names the record and pages the
 * answer. "Who changed what" comes from the row's actor and its previous/new values, and the screen
 * renders both rather than only the field names.
 */
import { callApi } from '@aqar/api-client';

export interface AuditEntry {
  id: string;
  action: string;
  entity: string;
  entityId: string;
  actorType: string;
  actorLabel: string;
  changedFields: string[];
  previousValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
  createdAt: string;
}

export interface AuditPage {
  entries: AuditEntry[];
  hasMore: boolean;
  nextCursor: { createdAt: string; id: string } | null;
}

export function listIdeaHistory(input: {
  entityId: string;
  limit?: number;
  cursor?: { createdAt: string; id: string } | null;
}): Promise<AuditPage> {
  return callApi('audit-history', { entity: 'idea', ...input });
}

/** What a recorded value is, so the screen knows how to say it. */
export type HistoryValueKind = 'text' | 'status' | 'sector' | 'converted';

export interface HistoryChange {
  /** The label's key under `ideas.history.fields`, or null for a field this screen has not met. */
  label: string | null;
  field: string;
  kind: HistoryValueKind;
  previous: unknown;
  next: unknown;
}

/**
 * The server names a changed field by its column and stores its values under the API's key, so the two
 * differ (`evaluation_impact` against `impact`). A field listed here is read under its value key.
 */
const RECORDED_FIELDS: Record<string, { key: string; label: string; kind: HistoryValueKind }> = {
  status: { key: 'status', label: 'status', kind: 'status' },
  evaluation_impact: { key: 'impact', label: 'impact', kind: 'text' },
  evaluation_confidence: { key: 'confidence', label: 'confidence', kind: 'text' },
  evaluation_effort: { key: 'effort', label: 'effort', kind: 'text' },
  evaluation_sector_id: { key: 'sectorId', label: 'sector', kind: 'sector' },
  evaluation_notes: { key: 'notes', label: 'notes', kind: 'text' },
  attachments: { key: 'fileName', label: 'attachment', kind: 'text' },
  converted_type: { key: 'convertedType', label: 'convertedTo', kind: 'converted' },
};

/** Recorded, but only an internal id: `converted_type` already says what the idea became. */
const INTERNAL_FIELDS = new Set(['converted_id']);

/** Said by a move without being listed as changed: why it was made. */
const MOVE_DETAILS = [
  { key: 'reason', label: 'reason' },
  { key: 'validationNotes', label: 'validationNotes' },
] as const;

const isEmpty = (value: unknown) => value === null || value === undefined || value === '';

/**
 * What one entry changed. An evaluation lists all five of its fields whether or not each one moved,
 * so a field whose value stayed the same is left out.
 */
export function describeChanges(entry: AuditEntry): HistoryChange[] {
  const previous = entry.previousValues ?? {};
  const next = entry.newValues ?? {};
  const changes: HistoryChange[] = [];
  for (const field of entry.changedFields) {
    if (INTERNAL_FIELDS.has(field)) continue;
    const known = RECORDED_FIELDS[field];
    const key = known?.key ?? field;
    const change: HistoryChange = {
      label: known?.label ?? null,
      field,
      kind: known?.kind ?? 'text',
      previous: previous[key],
      next: next[key],
    };
    const same = isEmpty(change.previous) ? isEmpty(change.next) : change.previous === change.next;
    if (!same) changes.push(change);
  }
  for (const { key, label } of MOVE_DETAILS) {
    if (!isEmpty(next[key]) && !entry.changedFields.includes(key)) {
      changes.push({ label, field: key, kind: 'text', previous: null, next: next[key] });
    }
  }
  return changes;
}
