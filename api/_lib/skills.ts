/**
 * Skills: instruction files the assistant loads for a job.
 *
 * File format (Markdown with a small header, one skill per file):
 *
 *   ---
 *   slug: email-draft-ar
 *   title: صياغة رسالة عميل
 *   job: email_draft            one of JOBS, or "any"
 *   triggers: [رسالة, ايميل]    words in the request that make it relevant
 *   source: https://...         where the text came from (omit for text written here)
 *   ---
 *   The instructions, in Markdown.
 *
 * Only the skills relevant to the request enter a prompt, and only within a token budget:
 * selectSkills() scores each enabled skill, takes the best first and stops when the budget is spent.
 * Everything it leaves out comes back with the reason, so the owner can see why a skill did not load.
 */
import { createHash } from 'node:crypto';
import { fetchPinnedPublicHttps, resolvePublicHost } from './safeFetch.js';

export const JOBS = ['email_draft', 'support_reply', 'lead_work', 'dev_help', 'search', 'any'] as const;
export type Job = (typeof JOBS)[number];

export interface SkillDraft {
  slug: string;
  title: string;
  job: Job;
  triggers: string[];
  source: string | null;
  body: string;
}

export function contentHash(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/** Arabic text costs more tokens per character than English; this errs high so the budget holds. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3);
}

const SLUG = /^[a-z0-9][a-z0-9-]{1,60}$/;

function parseList(raw: string): string[] {
  const inner = raw.trim().replace(/^\[/, '').replace(/\]$/, '');
  return inner
    .split(/[,،]/)
    .map((item) => item.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean)
    .slice(0, 30);
}

export function parseSkillFile(text: string): { ok: true; skill: SkillDraft } | { ok: false; error: string } {
  const normalised = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(normalised);
  if (!match) return { ok: false, error: 'The file must start with a --- header.' };
  const fields: Record<string, string> = {};
  for (const line of match[1].split('\n')) {
    const split = line.indexOf(':');
    if (split < 1) continue;
    fields[line.slice(0, split).trim().toLowerCase()] = line.slice(split + 1).trim();
  }
  const slug = (fields.slug ?? '').toLowerCase();
  if (!SLUG.test(slug)) {
    return { ok: false, error: 'slug must be lowercase letters, digits and dashes (2 to 61 characters).' };
  }
  const title = (fields.title ?? '').slice(0, 120);
  if (!title) return { ok: false, error: 'title is required.' };
  const job = (fields.job ?? 'any') as Job;
  if (!JOBS.includes(job)) return { ok: false, error: `job must be one of ${JOBS.join(', ')}.` };
  const body = match[2].trim();
  if (body.length < 20) return { ok: false, error: 'The instructions are empty or too short.' };
  if (body.length > 12000) return { ok: false, error: 'The instructions are over 12000 characters.' };
  const source = fields.source ? fields.source : null;
  return { ok: true, skill: { slug, title, job, triggers: parseList(fields.triggers ?? ''), source, body } };
}

export function serializeSkill(skill: SkillDraft): string {
  const header = [
    `slug: ${skill.slug}`,
    `title: ${skill.title}`,
    `job: ${skill.job}`,
    `triggers: [${skill.triggers.join(', ')}]`,
    ...(skill.source ? [`source: ${skill.source}`] : []),
  ];
  return `---\n${header.join('\n')}\n---\n${skill.body}\n`;
}

// ---------------------------------------------------------------------------
// Selection under a token budget
// ---------------------------------------------------------------------------

export interface SelectableSkill {
  id: string;
  slug: string;
  title: string;
  job: string;
  triggers: string[];
  body: string;
  version: number;
  enabled: boolean;
}

export interface Selection<T extends SelectableSkill> {
  chosen: Array<{ skill: T; score: number; tokens: number }>;
  skipped: Array<{ skill: T; reason: 'disabled' | 'other_job' | 'no_match' | 'over_budget' }>;
  tokensUsed: number;
  budget: number;
}

function norm(text: string): string {
  return text.toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
}

export function selectSkills<T extends SelectableSkill>(
  skills: T[],
  request: { job: Job; text: string; budgetTokens: number },
): Selection<T> {
  const haystack = norm(request.text);
  const skipped: Selection<T>['skipped'] = [];
  const scored: Array<{ skill: T; score: number; tokens: number }> = [];
  for (const skill of skills) {
    if (!skill.enabled) {
      skipped.push({ skill, reason: 'disabled' });
      continue;
    }
    const jobMatch = skill.job === request.job;
    const generic = skill.job === 'any';
    if (!jobMatch && !generic) {
      skipped.push({ skill, reason: 'other_job' });
      continue;
    }
    const hits = skill.triggers.filter((word) => word && haystack.includes(norm(word))).length;
    // A skill written for this job always qualifies; a generic one needs a trigger word.
    if (!jobMatch && hits === 0) {
      skipped.push({ skill, reason: 'no_match' });
      continue;
    }
    scored.push({ skill, score: (jobMatch ? 10 : 0) + hits * 3, tokens: estimateTokens(skill.body) });
  }
  scored.sort((a, b) => b.score - a.score || a.tokens - b.tokens);
  const chosen: Selection<T>['chosen'] = [];
  let used = 0;
  for (const entry of scored) {
    if (used + entry.tokens > request.budgetTokens) {
      skipped.push({ skill: entry.skill, reason: 'over_budget' });
      continue;
    }
    chosen.push(entry);
    used += entry.tokens;
  }
  return { chosen, skipped, tokensUsed: used, budget: request.budgetTokens };
}

export function renderSkillsForPrompt(chosen: Array<{ skill: SelectableSkill }>): string {
  if (chosen.length === 0) return '';
  return [
    'تعليمات المهارات التالية تخص هذا الطلب. اتبعها بدون أن تخالف القواعد أعلاه:',
    ...chosen.map(({ skill }) => `## ${skill.title}\n${skill.body}`),
  ].join('\n\n');
}

// ---------------------------------------------------------------------------
// Importing a skill from the web
// ---------------------------------------------------------------------------

export const MAX_IMPORT_BYTES = 200_000;

export type HostCheck = (hostname: string) => Promise<boolean>;

export const publicHostCheck: HostCheck = async (hostname) =>
  (await resolvePublicHost(hostname)).ok;

export async function fetchSkillSource(
  rawUrl: string,
  options: { fetcher?: typeof fetch; hostCheck?: HostCheck } = {},
): Promise<{ ok: true; url: string; text: string; hash: string; fetchedAt: string } | { ok: false; error: string }> {
  const fetcher = options.fetcher ?? fetch;
  if (process.env.NODE_ENV === 'production' && fetcher !== fetch) {
    return { ok: false, error: 'Custom fetch clients are not allowed in production.' };
  }
  const hostCheck = options.hostCheck ?? publicHostCheck;
  let current = rawUrl.trim();
  for (let hop = 0; hop < 4; hop += 1) {
    let parsed: URL;
    try {
      parsed = new URL(current);
    } catch {
      return { ok: false, error: 'That is not a valid address.' };
    }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return { ok: false, error: 'Only plain https addresses can be imported.' };
    }
    const requestInit: RequestInit = {
      redirect: 'manual',
      headers: { Accept: 'text/markdown,text/plain,text/*;q=0.8', 'User-Agent': 'AqarCode-CRM/1.0' },
      signal: AbortSignal.timeout(6000),
    };
    let response: Response;
    try {
      if (fetcher === fetch) {
        const resolution = await resolvePublicHost(parsed.hostname);
        if (!resolution.ok || (hostCheck !== publicHostCheck && !(await hostCheck(parsed.hostname)))) {
          return { ok: false, error: 'That address is not a public website.' };
        }
        // DNS was validated as public above and fetchPinnedPublicHttps pins the socket to that exact result.
        // codeql[js/request-forgery]

        response = await fetchPinnedPublicHttps(parsed, requestInit, {
          resolution,
          timeoutMs: 6000,
          maxBytes: MAX_IMPORT_BYTES,
        });
      } else {
        if (!(await hostCheck(parsed.hostname))) {
          return { ok: false, error: 'That address is not a public website.' };
        }
        response = await fetcher(parsed.toString(), requestInit);
      }
    } catch {
      return { ok: false, error: 'The address did not answer in time.' };
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) return { ok: false, error: 'The address redirected nowhere.' };
      current = new URL(location, parsed).toString();
      continue;
    }
    if (!response.ok) return { ok: false, error: `The address answered ${response.status}.` };
    const type = response.headers.get('content-type') ?? '';
    if (!/^text\//i.test(type)) return { ok: false, error: 'Only text or Markdown pages can be imported.' };
    const text = (await response.text()).slice(0, MAX_IMPORT_BYTES);
    if (text.trim().length < 20) return { ok: false, error: 'The page has no usable text.' };
    return { ok: true, url: parsed.toString(), text, hash: contentHash(text), fetchedAt: new Date().toISOString() };
  }
  return { ok: false, error: 'Too many redirects.' };
}
