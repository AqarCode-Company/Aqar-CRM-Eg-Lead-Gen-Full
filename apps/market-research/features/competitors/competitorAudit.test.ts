import { describe, expect, it } from 'vitest';
import { buildCompetitorAuditEntry, changedCompetitorFields } from './competitorAudit';

describe('competitor audit entries', () => {
  it('records the action, the entity and the actor', () => {
    const entry = buildCompetitorAuditEntry({
      action: 'competitor.created',
      entityId: 'cmp-1',
      entity: 'competitor',
      actorLabel: 'mostafa@example.com',
      newValues: { displayName: 'شركة النيل' },
    });
    expect(entry.action).toBe('competitor.created');
    expect(entry.entity).toBe('competitor');
    expect(entry.entityId).toBe('cmp-1');
    expect(entry.actorLabel).toBe('mostafa@example.com');
    expect(entry.actorType).toBe('user');
  });

  it('refuses a conversion entry that does not name the opportunity', () => {
    expect(() =>
      buildCompetitorAuditEntry({
        action: 'competitor.finding.converted',
        entityId: 'find-1',
        entity: 'finding',
        actorLabel: 'mostafa@example.com',
        newValues: { status: 'converted' },
      }),
    ).toThrow(/convertedOpportunityId/);
  });

  it('records the opportunity a finding became', () => {
    const entry = buildCompetitorAuditEntry({
      action: 'competitor.finding.converted',
      entityId: 'find-1',
      entity: 'finding',
      actorLabel: 'mostafa@example.com',
      newValues: { status: 'converted', convertedOpportunityId: 'opp-9' },
    });
    expect((entry.newValues as Record<string, unknown>).convertedOpportunityId).toBe('opp-9');
  });

  it('truncates long labels and field lists to the audit column sizes', () => {
    const entry = buildCompetitorAuditEntry({
      action: 'competitor.updated',
      entityId: 'cmp-1',
      actorLabel: 'x'.repeat(400),
      changedFields: Array.from({ length: 80 }, (_value, index) => `field${index}`),
    });
    expect(entry.action.length).toBeLessThanOrEqual(40);
    expect(entry.entity.length).toBeLessThanOrEqual(60);
    expect(entry.changedFields?.length).toBe(40);
  });
});

describe('changedCompetitorFields', () => {
  it('lists only the fields whose value changed', () => {
    const changed = changedCompetitorFields(
      { displayName: 'أ', status: 'active', updatedAt: 'old' },
      { displayName: 'أ', status: 'watch', updatedAt: 'new' },
    );
    expect(changed).toEqual(['status']);
  });

  it('treats a cleared field as a change', () => {
    expect(changedCompetitorFields({ notes: 'قديم' }, { notes: null })).toEqual(['notes']);
  });

  it('returns nothing when either side is missing', () => {
    expect(changedCompetitorFields(null, { status: 'active' })).toEqual([]);
    expect(changedCompetitorFields({ status: 'active' }, null)).toEqual([]);
  });
});
