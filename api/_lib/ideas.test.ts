import { describe, expect, it } from 'vitest';
import { IDEA_STATUSES, IDEA_TRANSITIONS, nextIdeaStatus } from './ideas.js';

describe('idea lifecycle', () => {
  it('walks the happy path', () => {
    expect(nextIdeaStatus('draft', 'submit')).toMatchObject({ ok: true, status: 'submitted' });
    expect(nextIdeaStatus('submitted', 'review')).toMatchObject({ ok: true, status: 'under_review' });
    expect(nextIdeaStatus('under_review', 'validate')).toMatchObject({
      ok: true,
      status: 'validated',
      requires: 'validationNotes',
    });
    expect(nextIdeaStatus('validated', 'archive')).toMatchObject({ ok: true, status: 'archived' });
  });

  it('refuses a transition from the wrong state', () => {
    expect(nextIdeaStatus('draft', 'validate')).toMatchObject({ ok: false, code: 'bad_state' });
  });

  it('refuses an unknown transition', () => {
    expect(nextIdeaStatus('draft', 'teleport')).toMatchObject({ ok: false, code: 'unknown_transition' });
  });

  it('requires a reason to reject or park', () => {
    expect(nextIdeaStatus('under_review', 'reject')).toMatchObject({ requires: 'reason' });
    expect(nextIdeaStatus('under_review', 'park')).toMatchObject({ requires: 'reason' });
  });

  it('never archives a converted idea', () => {
    expect(nextIdeaStatus('converted', 'archive').ok).toBe(false);
  });

  it('only targets statuses the schema accepts', () => {
    for (const rule of Object.values(IDEA_TRANSITIONS)) {
      expect(IDEA_STATUSES).toContain(rule.to);
    }
  });
});
