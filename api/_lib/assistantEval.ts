/**
 * Running an evaluation. One request runs one case in one arm, so each request fits a serverless
 * time limit; the client steps through the plan that evalStart returns. The owner starts it, picks
 * the provider and model, and pays for the calls: nothing here runs on its own. There is no
 * fallback to another provider, so a score always belongs to the model that was chosen.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { resolveModelForCall } from './assistant.js';
import { composeSystem } from './assistantPrompt.js';
import { JOB_DEFINITIONS, isRealJob, type RealJob } from './assistantJobs.js';
import { chatWithProvider, estimateCostUsd } from './providers.js';
import { toolSchemas } from './assistantTools.js';
import { casesForJob } from './goldenCases.js';
import { scoreOutput, summariseRun, type ArmResult } from './skillEval.js';
import { renderSkillsForPrompt } from './skills.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}
function str(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export async function evalStart(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const skillId = str(payload.skillId, 120);
  const providerId = str(payload.providerId, 120);
  const modelId = str(payload.modelId, 200);
  if (!skillId || !providerId || !modelId) return { status: 400, body: { error: 'Choose a skill, a provider and a model.' } };
  const pool = getDbPool();
  const skill = (
    await pool.query<{ id: string; job: string; current_version: number }>(
      `select id, job, current_version from crm.assistant_skills where id = $1 and workspace_id = $2`,
      [skillId, user.uid],
    )
  ).rows[0];
  if (!skill) return { status: 404, body: { error: 'No skill with that id.' } };
  const job = skill.job === 'any' ? str(payload.job, 20) : skill.job;
  if (!isRealJob(job)) return { status: 400, body: { error: 'This skill applies to every job; choose the job to evaluate it on.' } };
  const resolved = await resolveModelForCall(user.uid, providerId, modelId);
  if (!resolved.ok) return { status: resolved.status, body: { error: resolved.error } };
  const cases = casesForJob(job);
  const id = randomUUID();
  await pool.query(
    `insert into crm.assistant_eval_runs (id, workspace_id, skill_id, skill_version, job, provider_id, model_id, case_ids)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [id, user.uid, skillId, skill.current_version, job, providerId, modelId, cases.map((c) => c.id)],
  );
  return {
    status: 200,
    body: {
      runId: id,
      job,
      skillVersion: skill.current_version,
      steps: cases.flatMap((c) => (['baseline', 'with_skill'] as const).map((arm) => ({ caseId: c.id, arm }))),
      callsPlanned: cases.length * 2,
    },
  };
}

export async function evalStep(user: AuthUser, body: unknown, fetcher: typeof fetch = fetch): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const runId = str(payload.runId, 120);
  const caseId = str(payload.caseId, 60);
  const arm = payload.arm === 'baseline' ? 'baseline' : payload.arm === 'with_skill' ? 'with_skill' : null;
  if (!runId || !caseId || !arm) return { status: 400, body: { error: 'runId, caseId and arm are required.' } };
  const pool = getDbPool();
  const run = (
    await pool.query<{ skill_id: string; skill_version: number; job: string; provider_id: string; model_id: string; case_ids: string[] }>(
      `select skill_id, skill_version, job, provider_id, model_id, case_ids from crm.assistant_eval_runs where id = $1 and workspace_id = $2`,
      [runId, user.uid],
    )
  ).rows[0];
  if (!run || !run.case_ids.includes(caseId)) return { status: 404, body: { error: 'No such evaluation step.' } };
  const done = await pool.query(`select score, passed, error from crm.assistant_skill_runs
    where workspace_id = $1 and run_id = $2 and case_id = $3 and arm = $4`, [user.uid, runId, caseId, arm]);
  if (done.rows[0]) return { status: 200, body: { caseId, arm, repeated: true, ...done.rows[0] } };
  // A legacy row may point at this run while carrying another workspace_id. Do not treat it as
  // this owner's completed result, and do not disclose its score/output through the retry path.
  const foreignResult = await pool.query(
    `select 1 from crm.assistant_skill_runs
      where run_id = $1 and case_id = $2 and arm = $3 and workspace_id <> $4 limit 1`,
    [runId, caseId, arm, user.uid],
  );
  if (foreignResult.rowCount) return { status: 409, body: { error: 'An evaluation result conflicts with an existing record.' } };

  const testCase = casesForJob(run.job).find((c) => c.id === caseId);
  const version = (
    await pool.query<{ body: string; title: string }>(
      `select body, title from crm.assistant_skill_versions where skill_id = $1 and workspace_id = $2 and version = $3`,
      [run.skill_id, user.uid, run.skill_version],
    )
  ).rows[0];
  if (!testCase || !version) return { status: 404, body: { error: 'The case or the skill version no longer exists.' } };
  const resolved = await resolveModelForCall(user.uid, run.provider_id, run.model_id);
  if (!resolved.ok) return { status: resolved.status, body: { error: resolved.error } };

  const job = run.job as RealJob;
  const system = composeSystem({
    job,
    context: testCase.context,
    skillsText: arm === 'with_skill' ? renderSkillsForPrompt([{ skill: { title: version.title, body: version.body } as never }]) : '',
  });
  const started = Date.now();
  const tools = JOB_DEFINITIONS[job].tools;
  const result = await chatWithProvider(
    resolved.config,
    {
      model: resolved.model.id,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: testCase.input },
      ],
      tools: toolSchemas(tools),
    },
    fetcher,
  );
  const latency = Date.now() - started;

  let score = 0;
  let passed = false;
  let checks: unknown = null;
  let error: string | null = null;
  let output = '';
  let cost: number | null = null;
  if (!result.ok) {
    error = result.error ?? `HTTP ${result.status}`;
  } else {
    output = result.text;
    const scored = scoreOutput(testCase, { text: result.text, toolCalls: result.toolCalls });
    score = scored.score;
    passed = scored.passed;
    checks = scored.checks.map((entry) => ({ kind: entry.check.kind, passed: entry.passed, reason: entry.reason }));
    cost = estimateCostUsd(resolved.model, result.usage);
  }
  const saved = await pool.query(
    `insert into crm.assistant_skill_runs
       (id, workspace_id, skill_id, case_label, passed, notes, latency_ms, run_id, case_id, arm, skill_version, score, checks, output, error, cost_usd)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16)
     on conflict do nothing returning id`,
    [randomUUID(), user.uid, run.skill_id, testCase.label, passed, null, latency, runId, caseId, arm, run.skill_version, score, JSON.stringify(checks), output.slice(0, 4000), error, cost],
  );
  if (!saved.rowCount) {
    // Close the race where a conflicting legacy row appears after the preflight check. Only a
    // same-workspace row is a valid idempotent completion; a foreign collision fails closed.
    const ownResult = await pool.query<{ score: number | null; passed: boolean; error: string | null }>(
      `select score, passed, error from crm.assistant_skill_runs
        where workspace_id = $1 and run_id = $2 and case_id = $3 and arm = $4 limit 1`,
      [user.uid, runId, caseId, arm],
    );
    if (ownResult.rows[0]) return { status: 200, body: { caseId, arm, repeated: true, ...ownResult.rows[0] } };
    return { status: 409, body: { error: 'An evaluation result conflicts with an existing record.' } };
  }
  return { status: 200, body: { caseId, arm, score, passed, error, latencyMs: latency, costUsd: cost } };
}

interface ResultRow {
  case_id: string;
  case_label: string;
  arm: 'with_skill' | 'baseline';
  score: string | null;
  passed: boolean;
  error: string | null;
  checks: Array<{ kind: string; passed: boolean; reason: string }> | null;
  output: string | null;
  latency_ms: number | null;
  cost_usd: string | null;
}

/** The history for one skill: every run with its summary, and the failures in plain Arabic. */
export async function evalHistory(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const skillId = str(asRecord(body).skillId, 120);
  const pool = getDbPool();
  const runs = await pool.query<{ id: string; skill_version: number; job: string; model_id: string; provider_id: string | null; case_ids: string[]; created_at: Date }>(
    `select id, skill_version, job, model_id, provider_id, case_ids, created_at from crm.assistant_eval_runs
      where skill_id = $1 and workspace_id = $2 order by created_at desc limit 20`,
    [skillId, user.uid],
  );
  const out = [];
  for (const run of runs.rows) {
    const results = await pool.query<ResultRow>(
      `select case_id, case_label, arm, score, passed, error, checks, output, latency_ms, cost_usd
         from crm.assistant_skill_runs where run_id = $1 and workspace_id = $2 order by case_id, arm`,
      [run.id, user.uid],
    );
    const arms: ArmResult[] = results.rows.map((row) => ({
      caseId: row.case_id, arm: row.arm, score: Number(row.score ?? 0), passed: row.passed, error: row.error,
    }));
    out.push({
      id: run.id,
      version: run.skill_version,
      job: run.job,
      modelId: run.model_id,
      at: run.created_at.toISOString(),
      summary: summariseRun(run.case_ids.length, arms),
      totalCostUsd: results.rows.reduce((sum, row) => sum + Number(row.cost_usd ?? 0), 0),
      // The error log: every arm that errored or failed a check, with the reason, readable as is.
      problems: results.rows
        .filter((row) => row.error || !row.passed)
        .map((row) => ({
          caseId: row.case_id,
          caseLabel: row.case_label,
          arm: row.arm,
          error: row.error,
          failedChecks: (row.checks ?? []).filter((c) => !c.passed).map((c) => c.reason),
        })),
    });
  }
  return { status: 200, body: { runs: out } };
}
