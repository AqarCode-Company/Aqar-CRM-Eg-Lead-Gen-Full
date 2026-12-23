import { collection, doc, serverTimestamp, type DbHandle, type WriteBatch } from '@aqar/api-client';
const db: DbHandle = { kind: 'postgres-api' };
import type { ActorType } from './types';
import { makeId, sanitizeMapForFirestore } from './firestoreHelpers';

export interface AuditEntryInput {
  actorType?: ActorType;
  actorLabel: string;
  action: string;
  entity: string;
  entityId: string;
  previousValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  changedFields?: string[];
}

export function enqueueAuditLog(
  batch: WriteBatch,
  ownerId: string,
  entry: AuditEntryInput,
): string {
  const logId = makeId();
  const ref = doc(collection(db, 'workspaces', ownerId, 'auditLogs'), logId);
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 280) : 'server';

  batch.set(ref, {
    ownerId,
    actorType: entry.actorType ?? 'user',
    actorLabel: entry.actorLabel.slice(0, 160),
    action: entry.action.slice(0, 40),
    entity: entry.entity.slice(0, 60),
    entityId: entry.entityId.slice(0, 128),
    previousValues: sanitizeMapForFirestore(entry.previousValues),
    newValues: sanitizeMapForFirestore(entry.newValues),
    changedFields: (entry.changedFields ?? []).slice(0, 40),
    userAgent: ua,
    createdAt: serverTimestamp(),
  });

  return logId;
}
