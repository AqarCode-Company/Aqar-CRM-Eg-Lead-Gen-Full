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
