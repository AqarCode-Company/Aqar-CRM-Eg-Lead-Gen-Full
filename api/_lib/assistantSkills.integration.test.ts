import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID, randomBytes } from 'node:crypto';
import type { AuthUser } from './db';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl);

// Skills, versions, import provenance and the evaluation plumbing against a real database. The
// model is a stub that answers well only when the skill text is in the prompt: this proves the
// harness stores, scores and compares correctly. It says nothing about any real model.
integration('skills and evaluation against PostgreSQL', () => {
  const run = randomUUID().slice(0, 8);
  const ws = `skilltest-${run}`;
  const other = `skilltest-other-${run}`;
  let mod: typeof import('./assistantSkills');
  let evalMod: typeof import('./assistantEval');
  let pool: ReturnType<typeof import('./db').getDbPool>;
  // The full contract, not `{ uid }`: authenticateRequest is what enforces emailVerified, and a
  // narrowed literal here type-checked only because these tests are outside every typecheck include.
  const user: AuthUser = { uid: ws, email: null, emailVerified: true };
  const otherUser: AuthUser = { uid: other, email: null, emailVerified: true };
  const providerId = `prov-${run}`;
  let skillId = '';

  let modelCalls = 0;
  const stub = (async (_url: string, init: RequestInit) => {
    modelCalls += 1;
    const body = JSON.parse(String(init.body)) as { messages: Array<{ role: string; content: string }> };
    const system = body.messages[0].content;
    const withSkill = system.includes('MARKER-SKILL');
    const message = withSkill
      ? { content: 'أهلاً أستاذ سامح، يسعدنا التواصل معك وسنرسل لك التفاصيل. نعتذر عن التأخير، سنتأكد ونوافيك. لا توجد نتائج. غير متاح داخل النظام.', tool_calls: [{ id: 't', type: 'function', function: { name: 'draft_email', arguments: '{"to":"samh@example.invalid","subject":"تعريف","body":"أهلاً"}' } }] }
      : { content: 'ok' };
    return new Response(JSON.stringify({ choices: [{ message, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 5 } }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    process.env.ASSISTANT_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    const db = await import('./db');
    mod = await import('./assistantSkills');
    evalMod = await import('./assistantEval');
    const { sealSecret } = await import('./secretBox');
    pool = db.getDbPool();
    for (const id of [ws, other]) await pool.query(`insert into crm.workspaces (id, owner_id, owner_email) values ($1,$1,$2)`, [id, `${id}@example.invalid`]);
    const sealed = sealSecret('stub-key-not-real');
    const model = { id: 'stub-model', name: 'Stub', providerId, providerLabel: 'Stub', free: false, freeSuffix: false, priceKnown: false, contextLength: 8000, maxOutputTokens: null, promptPricePerMTok: null, completionPricePerMTok: null, hasNonTokenPrice: false, inputModalities: [], outputModalities: [], description: '', probe: { status: 'ok', at: new Date().toISOString(), latencyMs: 1, error: null } };
    await pool.query(
      `insert into crm.assistant_providers (id, workspace_id, kind, label, base_url, key_ciphertext, key_hint, models)
       values ($1,$2,'openai_compatible','Stub','https://stub.invalid/v1',$3,'…stub',$4::jsonb)`,
      [providerId, ws, typeof sealed === 'string' ? sealed : (sealed as { ciphertext: string }).ciphertext, JSON.stringify([model])],
    );
  });

  afterAll(async () => {
    await pool.query(`delete from crm.workspaces where id = any($1)`, [[ws, other]]); // cascades to everything above
    await pool.end();
  });

  it('versions a skill: a changed text is a new version, an unchanged save is not', async () => {
    const created = await mod.saveSkill(user, { slug: 'email-ar', title: 'مهارة', job: 'email_draft', triggers: ['رسالة'], body: 'MARKER-SKILL ابدأ بالتحية واذكر الاسم ولا تذكر سعرًا غير معطى.' });
    skillId = (created.body as { id: string }).id;
    expect((created.body as { version: number }).version).toBe(1);
    const same = await mod.saveSkill(user, { id: skillId, slug: 'email-ar', title: 'مهارة', job: 'email_draft', triggers: ['رسالة'], body: 'MARKER-SKILL ابدأ بالتحية واذكر الاسم ولا تذكر سعرًا غير معطى.' });
    expect((same.body as { version: number }).version).toBe(1);
    const edited = await mod.saveSkill(user, { id: skillId, slug: 'email-ar', title: 'مهارة', job: 'email_draft', triggers: ['رسالة'], body: 'MARKER-SKILL ابدأ بالتحية واذكر الاسم ولا تذكر سعرًا غير معطى. أنهِ بسؤال واحد.', changeNote: 'أضفت سؤالًا ختاميًا' });
    expect((edited.body as { version: number }).version).toBe(2);
    const detail = await mod.getSkill(user, { id: skillId });
    expect((detail.body as { versions: unknown[] }).versions).toHaveLength(2);
  });

  it('keeps skills per workspace', async () => {
    const mine = await mod.listSkills(user);
    const theirs = await mod.listSkills(otherUser);
    expect((mine.body as { skills: unknown[] }).skills).toHaveLength(1);
    expect((theirs.body as { skills: unknown[] }).skills).toHaveLength(0);
    expect((await mod.getSkill(otherUser, { id: skillId })).status).toBe(404);
    expect((await mod.setSkillEnabled(otherUser, { id: skillId, enabled: true })).status).toBe(404);
  });

  it('imports with provenance, stays disabled, and becomes adapted once the owner saves it', async () => {
    const fetcher = (async () => new Response('# Support tone\nAnswer politely and never promise a fix you cannot confirm. Ask one clarifying question.', { status: 200, headers: { 'content-type': 'text/markdown' } })) as unknown as typeof fetch;
    const imported = await mod.importSkill(user, { url: 'https://example.org/skills/support-tone.md' }, { fetcher, hostCheck: async () => true });
    expect(imported.status).toBe(200);
    const id = (imported.body as { id: string }).id;
    const row = (await pool.query(`select origin, enabled, source_url, source_hash, source_fetched_at from crm.assistant_skills where id=$1`, [id])).rows[0];
    expect(row).toMatchObject({ origin: 'imported', enabled: false, source_url: 'https://example.org/skills/support-tone.md' });
    expect(row.source_hash).toMatch(/^[0-9a-f]{64}$/);
    expect((await mod.setSkillEnabled(user, { id, enabled: true })).status).toBe(409);
    const saved = await mod.saveSkill(user, { id, file: '---\nslug: support-tone\ntitle: Support tone\njob: support_reply\ntriggers: [شكوى]\n---\nرد بأدب ولا تعد بحل لا تستطيع تأكيده. اسأل سؤالًا واحدًا للتوضيح.', changeNote: 'adapted to Arabic' });
    expect((saved.body as { origin: string }).origin).toBe('adapted');
    expect((await mod.setSkillEnabled(user, { id, enabled: true })).status).toBe(200);
  });

  it('runs the plan, scores both arms, stores history and a readable error log', async () => {
    const started = await evalMod.evalStart(user, { skillId, providerId, modelId: 'stub-model' });
    expect(started.status).toBe(200);
    const plan = started.body as { runId: string; steps: Array<{ caseId: string; arm: 'baseline' | 'with_skill' }> };
    expect(plan.steps).toHaveLength(6);
    for (const step of plan.steps) {
      const r = await evalMod.evalStep(user, { runId: plan.runId, ...step }, stub);
      expect(r.status).toBe(200);
    }
    const again = await evalMod.evalStep(user, { runId: plan.runId, ...plan.steps[0] }, stub);
    expect((again.body as { repeated?: boolean }).repeated).toBe(true); // a retried step never double-counts
    const history = await evalMod.evalHistory(user, { skillId });
    const runs = (history.body as { runs: Array<{ summary: { verdict: string; delta: number; withSkill: { scored: number } }; problems: Array<{ arm: string; failedChecks: string[] }> }> }).runs;
    expect(runs).toHaveLength(1);
    expect(runs[0].summary.withSkill.scored).toBe(3);
    expect(runs[0].summary.delta).toBeGreaterThan(0.1);
    expect(runs[0].summary.verdict).toBe('helps');
    // The error log names the arm, the case and the failed checks in words, for every failing arm.
    expect(runs[0].problems.some((p) => p.arm === 'baseline')).toBe(true);
    expect(runs[0].problems.every((p) => p.failedChecks.length > 0)).toBe(true);
  });

  it('does not reuse or disclose a foreign-workspace result attached to an owned evaluation run', async () => {
    const started = await evalMod.evalStart(user, { skillId, providerId, modelId: 'stub-model' });
    expect(started.status).toBe(200);
    const plan = started.body as { runId: string; steps: Array<{ caseId: string; arm: 'baseline' | 'with_skill' }> };
    const step = plan.steps[0];
    const foreignResultId = randomUUID();
    await pool.query(
      `insert into crm.assistant_skill_runs
         (id, workspace_id, skill_id, case_label, passed, run_id, case_id, arm, skill_version, score, output)
       values ($1,$2,$3,'foreign fixture',true,$4,$5,$6,1,1.0,'FOREIGN-PRIVATE-OUTPUT')`,
      [foreignResultId, other, skillId, plan.runId, step.caseId, step.arm],
    );
    const beforeCalls = modelCalls;
    try {
      const blocked = await evalMod.evalStep(user, { runId: plan.runId, ...step }, stub);
      expect(blocked.status).toBe(409);
      expect(blocked.body).toEqual({ error: 'An evaluation result conflicts with an existing record.' });
      expect(modelCalls).toBe(beforeCalls);
      expect(JSON.stringify(blocked.body)).not.toContain('FOREIGN-PRIVATE-OUTPUT');
    } finally {
      await pool.query('delete from crm.assistant_skill_runs where id = $1 and workspace_id = $2', [foreignResultId, other]);
    }
    const completed = await evalMod.evalStep(user, { runId: plan.runId, ...step }, stub);
    expect(completed.status).toBe(200);
    const repeated = await evalMod.evalStep(user, { runId: plan.runId, ...step }, stub);
    expect(repeated.body).toMatchObject({ caseId: step.caseId, arm: step.arm, repeated: true });
  });

  it('records a provider failure as an error, not a score', async () => {
    const started = await evalMod.evalStart(user, { skillId, providerId, modelId: 'stub-model' });
    const plan = started.body as { runId: string; steps: Array<{ caseId: string; arm: 'baseline' | 'with_skill' }> };
    const failing = (async () => new Response(JSON.stringify({ error: { message: 'rate limited' } }), { status: 429, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;
    const r = await evalMod.evalStep(user, { runId: plan.runId, ...plan.steps[0] }, failing);
    expect((r.body as { error: string | null }).error).toBeTruthy();
    const history = await evalMod.evalHistory(user, { skillId });
    const latest = (history.body as { runs: Array<{ id: string; summary: { withSkill: { errors: number }; baseline: { errors: number } } }> }).runs.find((x) => x.id === plan.runId);
    expect(latest?.summary.baseline.errors).toBe(1);
  });

  it('refuses another workspace running an evaluation on this skill', async () => {
    expect((await evalMod.evalStart(otherUser, { skillId, providerId, modelId: 'stub-model' })).status).toBe(404);
  });
});
