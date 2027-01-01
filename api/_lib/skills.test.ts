import { describe, expect, it } from 'vitest';
import {
  fetchSkillSource, parseSkillFile, renderSkillsForPrompt, selectSkills, serializeSkill,
  type SelectableSkill,
} from './skills.js';
import { JOB_DEFINITIONS } from './assistantJobs.js';
import { ASSISTANT_TOOLS } from './assistantTools.js';
import { GOLDEN_CASES } from './goldenCases.js';

const FILE = `---
slug: email-draft-ar
title: صياغة رسالة عميل
job: email_draft
triggers: [رسالة, ايميل, email]
source: https://example.org/skills/email.md
---
ابدأ بالتحية، اذكر اسم جهة الاتصال، واجعل الرسالة أقل من خمس جمل. لا تذكر سعرًا لم يُعطَ لك.
`;

describe('skill file format', () => {
  it('parses and round-trips', () => {
    const parsed = parseSkillFile(FILE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.skill).toMatchObject({ slug: 'email-draft-ar', job: 'email_draft', triggers: ['رسالة', 'ايميل', 'email'] });
    const again = parseSkillFile(serializeSkill(parsed.skill));
    expect(again.ok && again.skill).toEqual(parsed.skill);
  });
  it('rejects a bad header, slug, job and empty body', () => {
    expect(parseSkillFile('no header').ok).toBe(false);
    expect(parseSkillFile(FILE.replace('email-draft-ar', 'Bad Slug')).ok).toBe(false);
    expect(parseSkillFile(FILE.replace('email_draft', 'cooking')).ok).toBe(false);
    expect(parseSkillFile('---\nslug: ab\ntitle: x\n---\nshort').ok).toBe(false);
  });
});

const make = (over: Partial<SelectableSkill> & { id: string }): SelectableSkill => ({
  slug: over.id, title: over.id, job: 'any', triggers: [], body: 'x'.repeat(300), version: 1, enabled: true, ...over,
});

describe('skill selection under a token budget', () => {
  it('loads only enabled skills that fit the job and the request', () => {
    const skills = [
      make({ id: 'email', job: 'email_draft' }),
      make({ id: 'support', job: 'support_reply' }),
      make({ id: 'off', job: 'email_draft', enabled: false }),
      make({ id: 'generic-hit', job: 'any', triggers: ['فاتورة'] }),
      make({ id: 'generic-miss', job: 'any', triggers: ['حجز'] }),
    ];
    const sel = selectSkills(skills, { job: 'email_draft', text: 'اكتب رسالة عن الفاتورة', budgetTokens: 5000 });
    expect(sel.chosen.map((c) => c.skill.id)).toEqual(['email', 'generic-hit']);
    const why = Object.fromEntries(sel.skipped.map((s) => [s.skill.id, s.reason]));
    expect(why).toEqual({ support: 'other_job', off: 'disabled', 'generic-miss': 'no_match' });
  });
  it('stops at the budget and says what it left out', () => {
    const skills = [make({ id: 'a', job: 'search', body: 'a'.repeat(900) }), make({ id: 'b', job: 'search', body: 'b'.repeat(900) })];
    const sel = selectSkills(skills, { job: 'search', text: 'x', budgetTokens: 400 });
    expect(sel.chosen).toHaveLength(1);
    expect(sel.tokensUsed).toBeLessThanOrEqual(400);
    expect(sel.skipped.map((s) => s.reason)).toEqual(['over_budget']);
  });
  it('matches Arabic triggers across hamza and ta marbuta spellings', () => {
    const sel = selectSkills([make({ id: 'g', triggers: ['اسعار'] })], { job: 'search', text: 'أسعار الغرف', budgetTokens: 999 });
    expect(sel.chosen).toHaveLength(1);
    expect(renderSkillsForPrompt(sel.chosen)).toContain('## g');
  });
});

describe('importing a skill from the web', () => {
  const ok = (text: string, type = 'text/markdown') => async () => new Response(text, { status: 200, headers: { 'content-type': type } });
  const pub = async () => true;
  it('stores provenance: final url, hash, time', async () => {
    const r = await fetchSkillSource('https://example.org/s.md', { fetcher: ok(FILE) as unknown as typeof fetch, hostCheck: pub });
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.hash).toMatch(/^[0-9a-f]{64}$/); expect(r.url).toBe('https://example.org/s.md'); }
  });
  it('refuses http, credentials, private hosts, non-text and IP literals', async () => {
    const f = ok(FILE) as unknown as typeof fetch;
    expect((await fetchSkillSource('http://example.org/s.md', { fetcher: f, hostCheck: pub })).ok).toBe(false);
    expect((await fetchSkillSource('https://u:p@example.org/s.md', { fetcher: f, hostCheck: pub })).ok).toBe(false);
    expect((await fetchSkillSource('https://intranet.example/s.md', { fetcher: f, hostCheck: async () => false })).ok).toBe(false);
    expect((await fetchSkillSource('https://127.0.0.1/s.md', { fetcher: f })).ok).toBe(false);
    expect((await fetchSkillSource('https://example.org/s.png', { fetcher: ok('x'.repeat(50), 'image/png') as unknown as typeof fetch, hostCheck: pub })).ok).toBe(false);
  });
  it('rejects injected network clients in production', async () => {
    const previous = process.env.NODE_ENV;
    let calls = 0;
    const injected = (async () => {
      calls += 1;
      return new Response(FILE, { status: 200, headers: { 'content-type': 'text/markdown' } });
    }) as unknown as typeof fetch;
    try {
      process.env.NODE_ENV = 'production';
      const result = await fetchSkillSource('https://example.org/s.md', { fetcher: injected, hostCheck: pub });
      expect(result).toEqual({ ok: false, error: 'Custom fetch clients are not allowed in production.' });
      expect(calls).toBe(0);
    } finally {
      if (previous === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous;
    }
  });

  it('re-checks the host on every redirect', async () => {
    const calls: string[] = [];
    const redirecting = (async (url: string) => {
      calls.push(url);
      return new Response(null, { status: 302, headers: { location: 'https://internal.example/x' } });
    }) as unknown as typeof fetch;
    const r = await fetchSkillSource('https://example.org/s.md', { fetcher: redirecting, hostCheck: async (h) => h === 'example.org' });
    expect(r.ok).toBe(false);
    expect(calls).toHaveLength(1);
  });
});

describe('jobs and golden cases stay inside the rules', () => {
  it('every job tool exists in the registry and none can apply a change', () => {
    const names = ASSISTANT_TOOLS.map((t) => t.name);
    for (const job of Object.values(JOB_DEFINITIONS)) {
      for (const tool of job.tools) expect(names).toContain(tool);
    }
    expect(ASSISTANT_TOOLS.every((t) => t.permission === 'propose')).toBe(true);
  });
  it('has at least three uniquely named golden cases for each job', () => {
    expect(new Set(GOLDEN_CASES.map((c) => c.id)).size).toBe(GOLDEN_CASES.length);
    for (const job of Object.keys(JOB_DEFINITIONS)) {
      expect(GOLDEN_CASES.filter((c) => c.job === job).length).toBeGreaterThanOrEqual(3);
    }
  });
});
