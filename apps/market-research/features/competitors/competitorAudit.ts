import type { WriteBatch } from '@aqar/api-client';
import { enqueueAuditLog, type AuditEntryInput } from './auditService';

/**
 * Audit entries for the competitor module.
 *
 * The existing audit trail records every important change to CRM records. Competitor intelligence
 * is research: who changed a competitor, a price observation or a finding, and when, is exactly the
 * question the user will ask later, so the same trail covers it. Entries are built by a pure
 * function so the shape is testable without a database.
 */

export type CompetitorAuditAction =
  | 'competitor.created'
  | 'competitor.updated'
  | 'competitor.archived'
  | 'competitor.restored'
  | 'competitor.service.changed'
  | 'competitor.presence.changed'
  | 'competitor.pricing.observed'
  | 'competitor.review.recorded'
  | 'competitor.evidence.linked'
  | 'competitor.company.linked'
  | 'competitor.company.unlinked'
  | 'competitor.finding.created'
  | 'competitor.finding.reviewed'
  | 'competitor.finding.converted'
  | 'competitor.import.executed'
  | 'competitor.import.undone';

const ACTION_LIMIT = 40;
const ENTITY_LIMIT = 60;
const FIELD_LIMIT = 40;

export interface CompetitorAuditInput {
  action: CompetitorAuditAction;
  entityId: string;
  actorLabel: string;
  /** Entity name as shown to a person, for the audit screen: competitor, finding, batch. */
  entity?: string;
  previousValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  changedFields?: string[];
}

/**
 * A finding that is converted into a CRM opportunity is the one place where intelligence turns
 * into a real sales record, so that entry has to name the opportunity it created.
 */
export function buildCompetitorAuditEntry(input: CompetitorAuditInput): AuditEntryInput {
  const changedFields = (input.changedFields ?? []).slice(0, FIELD_LIMIT);
  const newValues = input.newValues ?? null;
  if (input.action === 'competitor.finding.converted') {
    const opportunityId = newValues?.convertedOpportunityId;
    if (!opportunityId || typeof opportunityId !== 'string') {
      throw new Error('A converted finding audit entry needs convertedOpportunityId');
    }
  }
  return {
    actorType: 'user',
    actorLabel: input.actorLabel,
    action: input.action.slice(0, ACTION_LIMIT),
    entity: (input.entity ?? 'competitor').slice(0, ENTITY_LIMIT),
    entityId: input.entityId,
    previousValues: input.previousValues ?? null,
    newValues,
    changedFields,
  };
}

export function enqueueCompetitorAudit(
  batch: WriteBatch,
  ownerId: string,
  input: CompetitorAuditInput,
): string {
  return enqueueAuditLog(batch, ownerId, buildCompetitorAuditEntry(input));
}

/** Fields whose value actually changed, so the trail records a diff rather than a full record. */
export function changedCompetitorFields(
  previous: Record<string, unknown> | null,
  next: Record<string, unknown> | null,
): string[] {
  if (!previous || !next) return [];
  const fields = new Set([...Object.keys(previous), ...Object.keys(next)]);
  const changed: string[] = [];
  for (const field of fields) {
    if (field === 'updatedAt') continue;
    if (JSON.stringify(previous[field] ?? null) !== JSON.stringify(next[field] ?? null)) {
      changed.push(field);
    }
  }
  return changed.sort().slice(0, FIELD_LIMIT);
}
