/**
 * Skills in the database: list, save (versioned), enable, import from the web, delete.
 * Everything is scoped by workspace_id. Nothing here calls a model.
 */
import { randomUUID } from 'node:crypto';
import { JOB_DEFINITIONS, type RealJob } from './assistantJobs.js';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';
import {
  JOBS,
  contentHash,
  estimateTokens,
  fetchSkillSource,
  parseSkillFile,
  type Job,
  type SelectableSkill,
  type SkillDraft,
} from './skills.js';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}
function str(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

interface SkillRow {
  id: string;
  slug: string;
  title: string;
  body: string;
  job: string;
  triggers: string[];
  enabled: boolean;
  current_version: number;
  origin: 'authored' | 'imported' | 'adapted';
  source_url: string | null;
  source_fetched_at: Date | null;
  source_hash: string | null;
  updated_at: Date;
}

const COLUMNS = `id, slug, title, body, job, triggers, enabled, current_version, origin, source_url,
                 source_fetched_at, source_hash, updated_at`;

function publicSkill(row: SkillRow) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    job: row.job,
    triggers: row.triggers ?? [],
    enabled: row.enabled,
    version: row.current_version,
    origin: row.origin,
    sourceUrl: row.source_url,
    sourceFetchedAt: row.source_fetched_at ? row.source_fetched_at.toISOString() : null,
    sourceHash: row.source_hash,
    tokens: estimateTokens(row.body),
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function loadSkillsForPrompt(workspaceId: string): Promise<SelectableSkill[]> {
  const result = await getDbPool().query<SkillRow>(
    `select ${COLUMNS} from crm.assistant_skills where workspace_id = $1 and enabled = true`,
    [workspaceId],
  );
  return result.rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    job: row.job,
    triggers: row.triggers ?? [],
    body: row.body,
    version: row.current_version,
    enabled: row.enabled,
  }));
}

export async function listSkills(user: AuthUser): Promise<DbApiResult> {
  const pool = getDbPool();
  const skills = await pool.query<SkillRow>(
    `select ${COLUMNS} from crm.assistant_skills where workspace_id = $1 order by title asc limit 200`,
    [user.uid],
  );
  const runs = await pool.query<{ skill_id: string; id: string; skill_version: number; created_at: Date }>(
    `select distinct on (skill_id) skill_id, id, skill_version, created_at
       from crm.assistant_eval_runs where workspace_id = $1 order by skill_id, created_at desc`,
    [user.uid],
  );
  const lastRun = new Map(runs.rows.map((row) => [row.skill_id, row]));
  return {
    status: 200,
    body: {
      jobs: JOBS.filter((job) => job !== 'any').map((job) => ({ id: job, labelAr: JOB_DEFINITIONS[job as RealJob].labelAr, labelEn: JOB_DEFINITIONS[job as RealJob].labelEn })),
      skills: skills.rows.map((row) => ({
        ...publicSkill(row),
        lastRun: lastRun.has(row.id)
          ? { id: lastRun.get(row.id)?.id, version: lastRun.get(row.id)?.skill_version, at: lastRun.get(row.id)?.created_at.toISOString() }
          : null,
      })),
    },
  };
}

export async function getSkill(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = str(asRecord(body).id, 120);
  const pool = getDbPool();
  const row = (
    await pool.query<SkillRow>(`select ${COLUMNS} from crm.assistant_skills where id = $1 and workspace_id = $2`, [id, user.uid])
  ).rows[0];
  if (!row) return { status: 404, body: { error: 'No skill with that id.' } };
  const versions = await pool.query(
    `select version, title, content_hash, change_note, created_at from crm.assistant_skill_versions
      where skill_id = $1 and workspace_id = $2 order by version desc limit 50`,
    [id, user.uid],
  );
  return {
    status: 200,
    body: {
      skill: { ...publicSkill(row), body: row.body },
      versions: versions.rows.map((v) => ({
        version: v.version, title: v.title, hash: v.content_hash, changeNote: v.change_note,
        createdAt: v.created_at.toISOString(),
      })),
    },
  };
}

function draftFromBody(payload: Record<string, unknown>): { ok: true; skill: SkillDraft } | { ok: false; error: string } {
  const file = typeof payload.file === 'string' ? payload.file : '';
  if (file) return parseSkillFile(file.slice(0, 20000));
  const job = str(payload.job, 20) as Job;
  const triggers = Array.isArray(payload.triggers) ? payload.triggers.map((t) => str(t, 40)).filter(Boolean).slice(0, 30) : [];
  const assembled = [
    '---',
    `slug: ${str(payload.slug, 61)}`,
    `title: ${str(payload.title, 120)}`,
    `job: ${JOBS.includes(job) ? job : 'any'}`,
    `triggers: [${triggers.join(', ')}]`,
    '---',
    str(payload.body, 12000),
  ].join('\n');
  return parseSkillFile(assembled);
}

/** Create a skill, or save a new version of one. A changed text is always a new version. */
export async function saveSkill(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const parsed = draftFromBody(payload);
  if (!parsed.ok) return { status: 400, body: { error: parsed.error } };
  const skill = parsed.skill;
  const changeNote = str(payload.changeNote, 300);
  const id = str(payload.id, 120);
  const pool = getDbPool();
  const hash = contentHash(skill.body);

  if (!id) {
    const taken = await pool.query(`select 1 from crm.assistant_skills where workspace_id = $1 and slug = $2`, [user.uid, skill.slug]);
    if (taken.rowCount) return { status: 409, body: { error: 'A skill with this slug already exists.' } };
    const newId = randomUUID();
    await pool.query(
      `insert into crm.assistant_skills (id, workspace_id, slug, title, body, source_url, enabled, job, triggers, current_version, origin)
       values ($1,$2,$3,$4,$5,$6,false,$7,$8,1,'authored')`,
      [newId, user.uid, skill.slug, skill.title, skill.body, skill.source, skill.job, skill.triggers],
    );
    await pool.query(
      `insert into crm.assistant_skill_versions (id, workspace_id, skill_id, version, title, body, content_hash, change_note)
       values ($1,$2,$3,1,$4,$5,$6,$7)`,
      [randomUUID(), user.uid, newId, skill.title, skill.body, hash, changeNote || 'initial'],
    );
    return { status: 200, body: { id: newId, version: 1, enabled: false } };
  }

  const existing = (
    await pool.query<SkillRow>(`select ${COLUMNS} from crm.assistant_skills where id = $1 and workspace_id = $2`, [id, user.uid])
  ).rows[0];
  if (!existing) return { status: 404, body: { error: 'No skill with that id.' } };
  const changed = contentHash(existing.body) !== hash || existing.title !== skill.title;
  const version = changed ? existing.current_version + 1 : existing.current_version;
  // The owner saving an imported skill is the review step: from then on it is adapted text.
  const origin = existing.origin === 'imported' ? 'adapted' : existing.origin;
  if (changed) {
    await pool.query(
      `insert into crm.assistant_skill_versions (id, workspace_id, skill_id, version, title, body, content_hash, change_note)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [randomUUID(), user.uid, id, version, skill.title, skill.body, hash, changeNote || 'edited'],
    );
  }
  await pool.query(
    `update crm.assistant_skills set title=$3, body=$4, job=$5, triggers=$6, current_version=$7, origin=$8, updated_at=now()
      where id=$1 and workspace_id=$2`,
    [id, user.uid, skill.title, skill.body, skill.job, skill.triggers, version, origin],
  );
  return { status: 200, body: { id, version, changed, origin } };
}

export async function setSkillEnabled(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const id = str(payload.id, 120);
  const enabled = payload.enabled === true;
  const row = (
    await getDbPool().query<SkillRow>(`select ${COLUMNS} from crm.assistant_skills where id = $1 and workspace_id = $2`, [id, user.uid])
  ).rows[0];
  if (!row) return { status: 404, body: { error: 'No skill with that id.' } };
  if (enabled && row.origin === 'imported') {
    return { status: 409, body: { error: 'راجع نص المهارة المستوردة واحفظه أولًا قبل تفعيلها.' } };
  }
  await getDbPool().query(`update crm.assistant_skills set enabled=$3, updated_at=now() where id=$1 and workspace_id=$2`, [id, user.uid, enabled]);
  return { status: 200, body: { id, enabled } };
}

export async function deleteSkill(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const id = str(asRecord(body).id, 120);
  const result = await getDbPool().query(`delete from crm.assistant_skills where id=$1 and workspace_id=$2 returning id`, [id, user.uid]);
  if (!result.rowCount) return { status: 404, body: { error: 'No skill with that id.' } };
  return { status: 200, body: { id } };
}

function slugFromUrl(url: string): string {
  const path = new URL(url).pathname.split('/').filter(Boolean).pop() ?? 'skill';
  const base = path.replace(/\.[a-z0-9]+$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return (base.length >= 2 ? base : 'skill').slice(0, 50);
}

/**
 * Pull a skill from a web page. The raw text is stored unchanged as version 1 with its source,
 * fetch time and hash, and the skill stays disabled until the owner reviews and saves it.
 */
export async function importSkill(
  user: AuthUser,
  body: unknown,
  deps: { fetcher?: typeof fetch; hostCheck?: (host: string) => Promise<boolean> } = {},
): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const url = str(asRecord(body).url, 500);
  if (!url) return { status: 400, body: { error: 'Paste the address of the skill.' } };
  const fetched = await fetchSkillSource(url, deps);
  if (!fetched.ok) return { status: 422, body: { error: fetched.error } };
  const header = parseSkillFile(fetched.text);
  const heading = /^#\s+(.+)$/m.exec(fetched.text)?.[1]?.trim();
  const draft: SkillDraft = header.ok
    ? { ...header.skill, source: fetched.url }
    : {
        slug: slugFromUrl(fetched.url),
        title: (heading ?? slugFromUrl(fetched.url)).slice(0, 120),
        job: 'any',
        triggers: [],
        source: fetched.url,
        body: fetched.text.trim().slice(0, 12000),
      };
  const pool = getDbPool();
  let slug = draft.slug;
  const taken = await pool.query(`select slug from crm.assistant_skills where workspace_id=$1 and slug like $2`, [user.uid, `${slug}%`]);
  if (taken.rowCount) slug = `${slug}-${taken.rowCount + 1}`.slice(0, 61);
  const id = randomUUID();
  await pool.query(
    `insert into crm.assistant_skills
       (id, workspace_id, slug, title, body, source_url, enabled, job, triggers, current_version, origin, source_fetched_at, source_hash)
     values ($1,$2,$3,$4,$5,$6,false,$7,$8,1,'imported',$9,$10)`,
    [id, user.uid, slug, draft.title, draft.body, fetched.url, draft.job, draft.triggers, fetched.fetchedAt, fetched.hash],
  );
  await pool.query(
    `insert into crm.assistant_skill_versions (id, workspace_id, skill_id, version, title, body, content_hash, change_note)
     values ($1,$2,$3,1,$4,$5,$6,$7)`,
    [randomUUID(), user.uid, id, draft.title, draft.body, contentHash(draft.body), `imported from ${fetched.url}`],
  );
  return { status: 200, body: { id, slug, version: 1, enabled: false, origin: 'imported', sourceUrl: fetched.url, fetchedAt: fetched.fetchedAt } };
}
