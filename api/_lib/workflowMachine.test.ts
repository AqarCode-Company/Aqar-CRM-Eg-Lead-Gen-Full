import { describe, expect, it } from 'vitest';
import { decideTransition, validateTemplate, type TemplateDefinition } from './workflowMachine.js';

const valid: TemplateDefinition = {
  stages: [
    { id: 's1', key: 'start', kind: 'start' },
    { id: 's2', key: 'review', kind: 'approval' },
    { id: 's3', key: 'done', kind: 'terminal' },
    { id: 's4', key: 'dropped', kind: 'terminal' },
  ],
  transitions: [
    { name: 'submit', from: 's1', to: 's2', guard: { requiredFields: ['title'] } },
    { name: 'approve', from: 's2', to: 's3', requiresApproval: true, onRejection: 'reject' },
    // The rejection route is the outcome of a rejected approval, so it does not itself need one.
    { name: 'reject', from: 's2', to: 's4' },
  ],
};

const codes = (definition: TemplateDefinition) => validateTemplate(definition).map((problem) => problem.code);

describe('workflow template validation', () => {
  it('accepts a reachable graph with one start and a terminal stage', () => {
    expect(validateTemplate(valid)).toEqual([]);
  });

  it('requires exactly one start stage', () => {
    expect(codes({ ...valid, stages: valid.stages.map((s) => ({ ...s, kind: s.id === 's2' ? 'start' : s.kind })) })).toContain('start_count');
  });

  it('requires a terminal stage', () => {
    const stages = valid.stages.map((s) => (s.kind === 'terminal' ? { ...s, kind: 'active' as const } : s));
    expect(codes({ ...valid, stages })).toContain('no_terminal');
  });

  it('refuses duplicate stage ids and transition names', () => {
    const duplicated = {
      ...valid,
      stages: [...valid.stages, { id: 's1', key: 'again', kind: 'active' as const }],
      transitions: [...valid.transitions, { name: 'submit', from: 's1', to: 's3' }],
    };
    expect(codes(duplicated)).toEqual(expect.arrayContaining(['duplicate_stage_id', 'duplicate_transition']));
  });

  it('refuses transitions that reference an unknown stage', () => {
    const broken = { ...valid, transitions: [{ name: 'x', from: 's1', to: 'nope' }] };
    expect(codes(broken)).toContain('unknown_stage');
  });

  it('refuses leaving a terminal stage or re-entering the start', () => {
    const broken = {
      ...valid,
      transitions: [
        ...valid.transitions,
        { name: 'out', from: 's3', to: 's2' },
        { name: 'back', from: 's2', to: 's1' },
      ],
    };
    expect(codes(broken)).toEqual(expect.arrayContaining(['leaves_terminal', 'enters_start']));
  });

  it('refuses an unreachable stage and a non-terminal dead end', () => {
    const orphan = { id: 's5', key: 'orphan', kind: 'active' as const };
    const broken = { ...valid, stages: [...valid.stages, orphan] };
    expect(codes(broken)).toEqual(expect.arrayContaining(['unreachable_stage', 'dead_end']));
  });
});

describe('workflow transition decision', () => {
  it('refuses an unknown transition', () => {
    expect(decideTransition(valid, 's1', 'teleport')).toMatchObject({ ok: false, code: 'unknown_transition' });
  });

  it('refuses a transition from another stage', () => {
    expect(decideTransition(valid, 's2', 'submit')).toMatchObject({ ok: false, code: 'wrong_stage' });
  });

  it('enforces the fixed guard vocabulary', () => {
    expect(decideTransition(valid, 's1', 'submit', { fields: { title: '  ' } })).toMatchObject({
      ok: false,
      code: 'missing_fields',
      missing: ['title'],
    });
    expect(decideTransition(valid, 's1', 'submit', { fields: { title: 'An idea' } })).toEqual({ ok: true, to: 's2' });
  });

  it('requires an approved decision for an approval transition', () => {
    expect(decideTransition(valid, 's2', 'approve')).toMatchObject({ ok: false, code: 'approval_required' });
    expect(decideTransition(valid, 's2', 'approve', { approval: 'approved' })).toEqual({ ok: true, to: 's3' });
  });

  it('follows the declared rejection route when the approval is rejected', () => {
    // A rejected approval is an outcome, not a failed transition: it has to reach the rejection stage.
    expect(decideTransition(valid, 's2', 'approve', { approval: 'rejected' })).toEqual({ ok: true, to: 's4' });
  });

  it('reports approval_rejected when the template declares no rejection route', () => {
    const withoutRoute: TemplateDefinition = {
      ...valid,
      transitions: valid.transitions.map((entry) =>
        entry.name === 'approve' ? { name: entry.name, from: entry.from, to: entry.to, requiresApproval: true } : entry,
      ),
    };
    expect(decideTransition(withoutRoute, 's2', 'approve', { approval: 'rejected' })).toMatchObject({
      ok: false,
      code: 'approval_rejected',
    });
  });

  it('refuses a rejection route that does not start from the current stage', () => {
    const misplaced: TemplateDefinition = {
      ...valid,
      transitions: valid.transitions.map((entry) =>
        entry.name === 'approve' ? { ...entry, onRejection: 'submit' } : entry,
      ),
    };
    expect(decideTransition(misplaced, 's2', 'approve', { approval: 'rejected' })).toMatchObject({
      ok: false,
      code: 'wrong_stage',
    });
  });
});
