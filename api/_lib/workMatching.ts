/**
 * Work matching: the profile of what he can actually do, and the posts he pasted, scored against it.
 *
 * There is no job feed here on purpose. Scraping the freelance platforms breaks their terms and
 * gets an account banned, so the input is a post he pasted or an import he made. The judgement —
 * does this fit, why, and what would disqualify it — lives in workMatch.ts, which is pure and
 * tested on its own. This module is the part that stores the profile and the posts, and it
 * recomputes every score from the current profile so a stored number can never drift.
 */
import { randomBytes } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { rankPosts, type JobPost, type Skill } from './workMatch.js';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function fail(status: number, error: string, code?: string): DbApiResult {
  return { status, body: code ? { error, code } : { error } };
}

/**
 * The profile he starts with. It is AqarCode's own stack, which is the work he wants more of; every
 * entry is editable and deletable, and a workspace that saves its own profile never sees this list
 * again.
 */
export const DEFAULT_SKILLS: readonly Skill[] = [
  { name: 'Next.js / React', aliases: ['next.js', 'nextjs', 'react', 'رياكت'], weight: 3 },
  { name: 'TypeScript', aliases: ['typescript', 'ts', 'تايب سكريبت'], weight: 3 },
  { name: 'PostgreSQL', aliases: ['postgres', 'postgresql', 'sql', 'قواعد بيانات'], weight: 2 },
  { name: 'واجهات عربية RTL', aliases: ['rtl', 'arabic ui', 'واجهة عربية', 'عربي'], weight: 3 },
  { name: 'Tailwind / تصميم واجهات', aliases: ['tailwind', 'figma', 'ui design', 'تصميم واجهات', 'تصميم'], weight: 2 },
  { name: 'Firebase Auth', aliases: ['firebase', 'auth', 'تسجيل دخول'], weight: 1 },
  { name: 'Vercel / نشر', aliases: ['vercel', 'deploy', 'نشر', 'استضافة'], weight: 1 },
  { name: 'تكامل واتساب / API', aliases: ['whatsapp api', 'webhook', 'whatsapp', 'واتساب'], weight: 2 },
  { name: 'تحسين محركات البحث SEO', aliases: ['seo', 'سيو', 'تحسين محركات'], weight: 1 },
];

/** Reads the stored profile, falling back to the starting one without writing it. */
export function parseSkills(raw: unknown): Skill[] {
  if (!Array.isArray(raw)) return [...DEFAULT_SKILLS];
  const skills: Skill[] = [];
  for (const entry of raw) {
    const item = asRecord(entry);
    const name = text(item.name);
    if (!name) continue;
    const aliases = Array.isArray(item.aliases)
      ? item.aliases.map((alias) => text(alias).toLowerCase()).filter(Boolean)
      : [];
    const weight = Number(item.weight);
    skills.push({
      name,
      aliases: aliases.length ? aliases : [name.toLowerCase()],
      weight: weight === 1 || weight === 2 || weight === 3 ? weight : 2,
    });
  }
  return skills.length ? skills : [...DEFAULT_SKILLS];
}

/**
 * Checks a profile the screen sent. A skill with no alias still matches on its own name, so the
 * aliases are optional; the weight decides how much the skill is worth, and 1 to 3 is the range
 * the scorer understands.
 */
export function validateSkills(
  raw: unknown,
): { ok: true; value: Skill[] } | { ok: false; error: string; code: string } {
  if (!Array.isArray(raw)) return { ok: false, error: 'A profile is a list of skills.', code: 'SKILLS_SHAPE' };
  if (raw.length > 60) return { ok: false, error: 'Sixty skills is the most a profile can hold.', code: 'SKILLS_TOO_MANY' };
  const skills: Skill[] = [];
  for (const entry of raw) {
    const item = asRecord(entry);
    const name = text(item.name);
    if (name.length < 2 || name.length > 80) {
      return { ok: false, error: 'Every skill needs a name between 2 and 80 characters.', code: 'SKILL_NAME' };
    }
    const aliases = Array.isArray(item.aliases)
      ? item.aliases.map((alias) => text(alias).toLowerCase()).filter(Boolean).slice(0, 12)
      : [];
    const weight = Number(item.weight);
    if (weight !== 1 && weight !== 2 && weight !== 3) {
      return { ok: false, error: 'A skill is worth 1, 2 or 3.', code: 'SKILL_WEIGHT' };
    }
    skills.push({ name, aliases: aliases.length ? aliases : [name.toLowerCase()], weight: weight as 1 | 2 | 3 });
  }
  return { ok: true, value: skills };
}

async function assertWritableWorkspace(workspaceId: string): Promise<DbApiResult | null> {
  const result = await getDbPool().query<{ is_demo: boolean }>(
    'select is_demo from crm.workspaces where id = $1',
    [workspaceId],
  );
  if (result.rows[0]?.is_demo) {
    return fail(403, 'This is a demo workspace: it can be read but not changed.', 'DEMO_READ_ONLY');
  }
  return null;
}

export async function readSkills(workspaceId: string): Promise<Skill[]> {
  const stored = await getDbPool().query<{ skills: unknown }>(
    'select skills from crm.skill_profiles where workspace_id = $1',
    [workspaceId],
  );
  return stored.rows[0] ? parseSkills(stored.rows[0].skills) : [...DEFAULT_SKILLS];
}

interface PostRow {
  id: string;
  title: string;
  body: string;
  source_url: string | null;
  budget: string | null;
  status: string;
  created_at: Date;
}

/**
 * The screen's read: the profile, and every saved post scored against it right now. Scores are
 * computed here rather than read from the row, so editing the profile reorders the list without a
 * migration or a background pass.
 */
export async function workMatchingOverview(user: AuthUser): Promise<DbApiResult> {
  const skills = await readSkills(user.uid);
  const posts = await getDbPool().query<PostRow>(
    `select id, title, body, source_url, budget, status, created_at
       from crm.work_posts
      where workspace_id = $1
      order by created_at desc
      limit 200`,
    [user.uid],
  );

  const scored = rankPosts(
    posts.rows.map<JobPost>((row) => ({ id: row.id, title: row.title, body: row.body, budget: row.budget })),
    skills,
  );
  const byId = new Map(posts.rows.map((row) => [row.id, row]));
  const items = scored.map((match) => {
    const row = byId.get(match.jobId)!;
    return {
      id: row.id,
      title: row.title,
      body: row.body,
      sourceUrl: row.source_url,
      budget: row.budget,
      status: row.status,
      createdAt: row.created_at.toISOString(),
      score: match.score,
      verdict: match.verdict,
      matched: match.matched,
      missingCore: match.missingCore,
      redFlags: match.redFlags,
    };
  });

  return {
    status: 200,
    body: {
      skills,
      posts: items,
      counts: {
        total: items.length,
        take: items.filter((item) => item.verdict === 'take').length,
        ask: items.filter((item) => item.verdict === 'ask').length,
        pass: items.filter((item) => item.verdict === 'pass').length,
        shortlisted: items.filter((item) => item.status === 'shortlisted').length,
      },
    },
  };
}

export async function workPostAdd(user: AuthUser, raw: unknown): Promise<DbApiResult> {
  const refused = await assertWritableWorkspace(user.uid);
  if (refused) return refused;

  const body = asRecord(raw);
  const title = text(body.title);
  const postBody = text(body.body);
  const sourceUrl = text(body.sourceUrl) || null;
  const budget = text(body.budget) || null;

  if (title.length < 3 || title.length > 200) {
    return fail(400, 'A post needs a title between 3 and 200 characters.', 'TITLE');
  }
  if (postBody.length < 20 || postBody.length > 20_000) {
    return fail(400, 'Paste the post itself, at least 20 characters and no more than 20000.', 'BODY');
  }
  if (sourceUrl && !/^https?:\/\//i.test(sourceUrl)) {
    return fail(400, 'A source link has to start with http:// or https://.', 'SOURCE_URL');
  }

  const id = `post_${randomBytes(9).toString('hex')}`;
  await getDbPool().query(
    `insert into crm.work_posts (id, workspace_id, title, body, source_url, budget)
     values ($1, $2, $3, $4, $5, $6)`,
    [id, user.uid, title, postBody, sourceUrl, budget],
  );

  const skills = await readSkills(user.uid);
  const [match] = rankPosts([{ id, title, body: postBody, budget }], skills);
  return { status: 200, body: { id, score: match.score, verdict: match.verdict, matched: match.matched } };
}

const POST_STATUSES = ['new', 'shortlisted', 'applied', 'dropped'] as const;

export async function workPostStatus(user: AuthUser, raw: unknown): Promise<DbApiResult> {
  const refused = await assertWritableWorkspace(user.uid);
  if (refused) return refused;
  const body = asRecord(raw);
  const id = text(body.id);
  const status = text(body.status);
  if (!id) return fail(400, 'Which post?', 'POST_ID');
  if (!POST_STATUSES.includes(status as (typeof POST_STATUSES)[number])) {
    return fail(400, 'Unknown status.', 'POST_STATUS');
  }
  const result = await getDbPool().query(
    'update crm.work_posts set status = $1, updated_at = now() where id = $2 and workspace_id = $3',
    [status, id, user.uid],
  );
  if ((result.rowCount ?? 0) === 0) return fail(404, 'That post is not in this workspace.', 'POST_UNKNOWN');
  return { status: 200, body: { id, status } };
}

export async function workPostRemove(user: AuthUser, raw: unknown): Promise<DbApiResult> {
  const refused = await assertWritableWorkspace(user.uid);
  if (refused) return refused;
  const id = text(asRecord(raw).id);
  if (!id) return fail(400, 'Which post?', 'POST_ID');
  const result = await getDbPool().query('delete from crm.work_posts where id = $1 and workspace_id = $2', [
    id,
    user.uid,
  ]);
  if ((result.rowCount ?? 0) === 0) return fail(404, 'That post is not in this workspace.', 'POST_UNKNOWN');
  return { status: 200, body: { removed: id } };
}

/** Replaces the whole profile. The screen sends every skill it shows, so a delete is a delete. */
export async function workProfileSave(user: AuthUser, raw: unknown): Promise<DbApiResult> {
  const refused = await assertWritableWorkspace(user.uid);
  if (refused) return refused;
  const checked = validateSkills(asRecord(raw).skills);
  if (!checked.ok) return fail(400, checked.error, checked.code);

  await getDbPool().query(
    `insert into crm.skill_profiles (workspace_id, skills, updated_at) values ($1, $2::jsonb, now())
     on conflict (workspace_id) do update set skills = excluded.skills, updated_at = now()`,
    [user.uid, JSON.stringify(checked.value)],
  );
  return { status: 200, body: { skills: checked.value } };
}
