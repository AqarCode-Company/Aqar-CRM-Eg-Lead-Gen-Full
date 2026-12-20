/**
 * The workflow engine's decision core: pure, testable, and independent of storage.
 *
 * A template is a small directed graph of stages and named transitions with a fixed guard
 * vocabulary (required fields, approval). This module validates the graph and decides one
 * transition. Persistence, authorization, idempotency and event history belong to the runtime that
 * will call it; nothing here touches a database or executes code from a template.
 */

export type StageKind = 'start' | 'active' | 'approval' | 'terminal';

export interface StageDefinition {
  id: string;
  key: string;
  kind: StageKind;
}

/** The only guard vocabulary. It is interpreted, never evaluated as code. */
export interface GuardSpec {
  requiredFields?: string[];
}

export interface TransitionRule {
  name: string;
  from: string;
  to: string;
  guard?: GuardSpec;
  requiresApproval?: boolean;
  /**
   * The transition to take instead when the approval comes back rejected, by name. Without it a
   * rejection can only fail the transition, which leaves an approval stage with a rejected decision
   * and no way to record the outcome as a stage run (`rejected` in the design doc).
   */
  onRejection?: string;
}

export interface TemplateDefinition {
  stages: StageDefinition[];
  transitions: TransitionRule[];
}

export interface TemplateProblem {
  code: string;
  detail: string;
}

/** Structural rules a template must satisfy before it may be published. */
export function validateTemplate(definition: TemplateDefinition): TemplateProblem[] {
  const problems: TemplateProblem[] = [];
  const stages = Array.isArray(definition.stages) ? definition.stages : [];
  const transitions = Array.isArray(definition.transitions) ? definition.transitions : [];

  const ids = new Set<string>();
  const keys = new Set<string>();
  for (const stage of stages) {
    if (!stage.id) problems.push({ code: 'stage_without_id', detail: 'Every stage needs an id.' });
    else if (ids.has(stage.id)) problems.push({ code: 'duplicate_stage_id', detail: `Stage ${stage.id} is repeated.` });
    ids.add(stage.id);
    if (keys.has(stage.key)) problems.push({ code: 'duplicate_stage_key', detail: `Stage key ${stage.key} is repeated.` });
    keys.add(stage.key);
  }

  const starts = stages.filter((stage) => stage.kind === 'start');
  if (starts.length !== 1) {
    problems.push({ code: 'start_count', detail: `Exactly one start stage is required; found ${starts.length}.` });
  }
  if (!stages.some((stage) => stage.kind === 'terminal')) {
    problems.push({ code: 'no_terminal', detail: 'At least one terminal stage is required.' });
  }

  const names = new Set<string>();
  for (const transition of transitions) {
    if (names.has(transition.name)) {
      problems.push({ code: 'duplicate_transition', detail: `Transition ${transition.name} is repeated.` });
    }
    names.add(transition.name);
    const from = stages.find((stage) => stage.id === transition.from);
    const to = stages.find((stage) => stage.id === transition.to);
    if (!from || !to) {
      problems.push({ code: 'unknown_stage', detail: `Transition ${transition.name} references a stage that is not in the template.` });
      continue;
    }
    if (from.kind === 'terminal') {
      problems.push({ code: 'leaves_terminal', detail: `Transition ${transition.name} leaves terminal stage ${from.key}.` });
    }
    if (to.kind === 'start') {
      problems.push({ code: 'enters_start', detail: `Transition ${transition.name} re-enters the start stage.` });
    }
  }

  // Reachability from the start, and no dead ends before a terminal stage.
  const start = starts[0];
  if (start) {
    const reachable = new Set<string>([start.id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const transition of transitions) {
        if (reachable.has(transition.from) && !reachable.has(transition.to)) {
          reachable.add(transition.to);
          grew = true;
        }
      }
    }
    for (const stage of stages) {
      if (!reachable.has(stage.id)) {
        problems.push({ code: 'unreachable_stage', detail: `Stage ${stage.key} cannot be reached from the start.` });
      }
    }
  }
  for (const stage of stages) {
    const outgoing = transitions.filter((transition) => transition.from === stage.id);
    if (stage.kind !== 'terminal' && outgoing.length === 0) {
      problems.push({ code: 'dead_end', detail: `Stage ${stage.key} has no outgoing transition and is not terminal.` });
    }
  }
  return problems;
}

export interface TransitionContext {
  fields?: Record<string, unknown>;
  approval?: 'approved' | 'rejected';
}

export type TransitionDecision =
  | { ok: true; to: string }
  | {
      ok: false;
      code:
        | 'unknown_transition'
        | 'wrong_stage'
        | 'missing_fields'
        | 'approval_required'
        | 'approval_rejected';
      error: string;
      missing?: string[];
    };

function present(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

/** Decide one transition from the instance's current stage. Pure: no side effects. */
export function decideTransition(
  definition: TemplateDefinition,
  currentStageId: string,
  transitionName: string,
  context: TransitionContext = {},
): TransitionDecision {
  const transition = definition.transitions.find((entry) => entry.name === transitionName);
  if (!transition) {
    return { ok: false, code: 'unknown_transition', error: `Unknown transition: ${transitionName}.` };
  }
  if (transition.from !== currentStageId) {
    return { ok: false, code: 'wrong_stage', error: 'That transition does not start from the current stage.' };
  }
  const fields = context.fields ?? {};
  const missing = (transition.guard?.requiredFields ?? []).filter((field) => !present(fields[field]));
  if (missing.length) {
    return { ok: false, code: 'missing_fields', error: `Missing required fields: ${missing.join(', ')}.`, missing };
  }
  if (transition.requiresApproval) {
    if (context.approval === 'rejected') {
      // A rejection is an outcome, not a failure: follow the declared rejection route when the
      // template has one, so the instance reaches its rejection stage instead of stopping here.
      const rejection = transition.onRejection
        ? definition.transitions.find((entry) => entry.name === transition.onRejection)
        : undefined;
      if (!rejection) {
        return { ok: false, code: 'approval_rejected', error: 'The approval was rejected.' };
      }
      if (rejection.from !== currentStageId) {
        return {
          ok: false,
          code: 'wrong_stage',
          error: `The rejection route ${rejection.name} does not start from the current stage.`,
        };
      }
      return { ok: true, to: rejection.to };
    }
    if (context.approval !== 'approved') {
      return { ok: false, code: 'approval_required', error: 'This transition requires an approval.' };
    }
  }
  return { ok: true, to: transition.to };
}
