import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  type DbHandle,
  type DocumentData,
} from '@aqar/api-client';
import { toDate } from './firestoreHelpers';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import type { AuditLog } from './types';

/** The CRM data layer for the ported routes (workspace-scoped by the server). */
const db: DbHandle = { kind: 'postgres-api' };

function col(ownerId: string, name: string) {
  return collection(db, 'workspaces', ownerId, name);
}
export async function listAuditLogs(ownerId: string, maxRows = 100, signal?: AbortSignal): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(
      query(col(ownerId, 'auditLogs'), orderBy('createdAt', 'desc'), limit(maxRows)),
      { signal },
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        actorType: data.actorType,
        actorLabel: String(data.actorLabel),
        action: String(data.action),
        entity: String(data.entity),
        entityId: String(data.entityId),
        previousValues: data.previousValues ?? null,
        newValues: data.newValues ?? null,
        changedFields: Array.isArray(data.changedFields) ? data.changedFields.map(String) : [],
        userAgent: data.userAgent ?? null,
        createdAt: toDate(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspaces/${ownerId}/auditLogs`);
  }
}
