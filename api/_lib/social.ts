/**
 * A month of content, the posts in it, and the owner's approval.
 *
 * The plan is arithmetic (socialPlan.ts); the words are a model call per slot, done in small
 * batches so no function sits inside one long generation; the approval is the owner's, one post at
 * a time or a whole month at once. Nothing in this file publishes by itself: publishing is the
 * next file, and it asks for an approved post and a connected account every time.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { chatCompletion } from './openrouter.js';
import { resolveModelForCall } from './assistant.js';
import { buildMonthPlan, monthStart, type PlanSlot } from './socialPlan.js';
import { marketEntry, type MarketEntry } from './socialMarket.js';
import { buildPostPrompt, parsePostDraft, type BrandVoice, type MonthBrief } from './socialContent.js';
import { asRecord, num, text, type AccountRow } from './socialAccounts.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

export interface PostRow {
  id: string;
  calendar_id: string;
  account_id: string;
  position: number;
  slot_date: string;
  slot_time: string;
  format: 'image' | 'carousel' | 'reel' | 'story' | 'text';
  pillar: string;
  pain_key: string | null;
  audience: 'guest' | 'owner';
  headline: string | null;
  caption: string | null;
  hashtags: string | null;
  design_brief: Record<string, unknown>;
  video_brief: Record<string, unknown>;
  media_url: string | null;
  status: string;
  edited: boolean;
  approved_at: Date | null;
  scheduled_at: Date | null;
  published_at: Date | null;
  external_id: string | null;
  error: string | null;
}

function publicPost(row: PostRow) {
  const entry = marketEntry(row.pain_key);
  return {
    id: row.id,
    calendarId: row.calendar_id,
    accountId: row.account_id,
    position: row.position,
    date: typeof row.slot_date === 'string' ? row.slot_date : new Date(row.slot_date).toISOString().slice(0, 10),
    time: row.slot_time,
    format: row.format,
    pillar: row.pillar,
    painKey: row.pain_key,
    pain: entry ? { title: entry.title, quote: entry.quote, source: entry.source, answer: entry.answer } : null,
    audience: row.audience,
    headline: row.headline,
    caption: row.caption,
    hashtags: row.hashtags,
    designBrief: row.design_brief ?? {},
    videoBrief: row.video_brief ?? {},
    mediaUrl: row.media_url,
    status: row.status,
    edited: row.edited,
    approvedAt: row.approved_at ? row.approved_at.toISOString() : null,
    scheduledAt: row.scheduled_at ? row.scheduled_at.toISOString() : null,
    publishedAt: row.published_at ? row.published_at.toISOString() : null,
    externalId: row.external_id,
    error: row.error,
  };
}

const POST_COLUMNS = `id, calendar_id, account_id, position, slot_date, slot_time, format, pillar,
  pain_key, audience, headline, caption, hashtags, design_brief, video_brief, media_url, status,
  edited, approved_at, scheduled_at, published_at, external_id, error`;

export async function listCalendars(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const accountId = text(asRecord(body).accountId, 80) || null;
  const result = await getDbPool().query(
    `select c.id, c.account_id, c.month, c.status, c.generated, c.planned, c.created_at, c.generated_at,
            a.display_name, a.platform,
            (select count(*)::int from crm.social_posts p where p.calendar_id = c.id and p.workspace_id = c.workspace_id and p.status = 'approved') approved,
            (select count(*)::int from crm.social_posts p where p.calendar_id = c.id and p.workspace_id = c.workspace_id and p.status = 'published') published
       from crm.social_calendars c
       join crm.social_accounts a on a.id = c.account_id and a.workspace_id = c.workspace_id
      where c.workspace_id = $1 and ($2::text is null or c.account_id = $2)
      order by c.month desc, c.created_at desc
      limit 24`,
    [user.uid, accountId],
  );
  return { status: 200, body: { calendars: result.rows } };
}

export async function getCalendar(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const id = text(payload.id, 80);
  if (!id) return { status: 400, body: { code: 'no_id', error: 'Which calendar?' } };
  const pool = getDbPool();
  const calendar = (
    await pool.query(
      `select c.*, a.display_name, a.platform, a.company_id, a.brand_voice, a.timezone, co.name_ar company_name
         from crm.social_calendars c
         join crm.social_accounts a on a.id = c.account_id and a.workspace_id = c.workspace_id
         left join crm.companies co on co.id = a.company_id and co.workspace_id = a.workspace_id
        where c.id = $1 and c.workspace_id = $2`,
      [id, user.uid],
    )
  ).rows[0];
  if (!calendar) return { status: 404, body: { code: 'not_found', error: 'No such calendar.' } };
  const posts = (
    await pool.query<PostRow>(
      `select ${POST_COLUMNS} from crm.social_posts where calendar_id = $1 and workspace_id = $2
        order by slot_date asc, slot_time asc, position asc`,
      [id, user.uid],
    )
  ).rows;
  return {
    status: 200,
    body: {
      calendar: {
        ...calendar,
        month: new Date(calendar.month).toISOString().slice(0, 7),
      },
      posts: posts.map(publicPost),
    },
  };
}

/**
 * Build the month's slots. No model is called here: the plan lands as empty slots with their day,
 * format and the market entry each one answers, so the owner can see the shape of the month before
 * paying for a single generation.
 */
export async function createCalendar(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const accountId = text(payload.accountId, 80);
  if (!accountId) return { status: 400, body: { code: 'no_account', error: 'Which account is this month for?' } };
  const month = text(payload.month, 7);
  const start = monthStart(month);
  if (!start) return { status: 400, body: { code: 'bad_month', error: 'The month must look like 2026-12.' } };

  const pool = getDbPool();
  const account = (
    await pool.query<AccountRow & { name_ar: string | null }>(
      `select a.*, c.name_ar from crm.social_accounts a
         left join crm.companies c on c.id = a.company_id and c.workspace_id = a.workspace_id
        where a.id = $1 and a.workspace_id = $2`,
      [accountId, user.uid],
    )
  ).rows[0];
  if (!account) return { status: 404, body: { code: 'not_found', error: 'No such account.' } };

  // The audience follows the platform's page: a client's page talks to its guest, AqarCode's own
  // account talks to the owner. It is stored per post so it can be changed one post at a time.
  const audience = text(payload.audience, 10) === 'owner' ? 'owner' : 'guest';
  const perWeek = num(payload.perWeek) ?? undefined;
  const skipDates = Array.isArray(payload.skipDates) ? payload.skipDates.map((entry) => text(entry, 10)) : [];
  const slots = buildMonthPlan({ month, audience, perWeek, skipDates });
  if (!slots.length) return { status: 400, body: { code: 'empty_plan', error: 'That month produced no slots.' } };

  const brief = asRecord(payload.brief) as MonthBrief;
  const calendarId = randomUUID();
  const client = await pool.connect();
  try {
    await client.query('begin');
    const existing = await client.query<{ id: string }>(
      'select id from crm.social_calendars where account_id = $1 and month = $2 and workspace_id = $3 for update',
      [accountId, start, user.uid],
    );
    if (existing.rowCount) {
      // A month already exists: its published posts are history, so the plan is not rewritten under
      // them. He gets the calendar he has, and is told why.
      await client.query('rollback');
      return {
        status: 409,
        body: {
          code: 'month_exists',
          error: 'This month is already planned for that account.',
          calendarId: existing.rows[0].id,
        },
      };
    }
    await client.query(
      `insert into crm.social_calendars (id, workspace_id, account_id, month, brief, planned, status)
       values ($1, $2, $3, $4, $5::jsonb, $6, 'draft')`,
      [calendarId, user.uid, accountId, start, JSON.stringify(brief), slots.length],
    );
    for (const slot of slots) {
      await client.query(
        `insert into crm.social_posts
           (id, workspace_id, calendar_id, account_id, position, slot_date, slot_time, format, pillar,
            pain_key, audience, status)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'draft')`,
        [
          randomUUID(),
          user.uid,
          calendarId,
          accountId,
          slot.position,
          slot.date,
          slot.time,
          slot.format,
          slot.pillar,
          slot.painKey,
          slot.audience,
        ],
      );
    }
    await client.query('commit');
  } catch (err) {
    await client.query('rollback').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
  return getCalendar(user, { id: calendarId });
}

/**
 * Fill the next few empty slots. Small batches on purpose: one model call per post, a handful per
 * request, and the screen calls again until the month is full. A post the model gets wrong is
 * refused and its slot stays empty with the reason on it, rather than a plausible post about
 * nothing.
 */
export async function generateStep(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const id = text(payload.id, 80);
  if (!id) return { status: 400, body: { code: 'no_id', error: 'Which calendar?' } };
  const batch = Math.max(1, Math.min(4, Math.round(num(payload.batch) ?? 2)));
  const pool = getDbPool();

  const calendar = (
    await pool.query(
      `select c.*, a.display_name, a.platform, a.brand_voice, a.company_id, a.timezone,
              co.name_ar, co.name_en, co.region_label, co.property_type, co.room_count
         from crm.social_calendars c
         join crm.social_accounts a on a.id = c.account_id and a.workspace_id = c.workspace_id
         left join crm.companies co on co.id = a.company_id and co.workspace_id = a.workspace_id
        where c.id = $1 and c.workspace_id = $2`,
      [id, user.uid],
    )
  ).rows[0];
  if (!calendar) return { status: 404, body: { code: 'not_found', error: 'No such calendar.' } };

  const model = await resolveGenerator(user.uid, text(payload.providerId, 80), text(payload.modelId, 200));
  if (!model.ok) return { status: model.status, body: { code: 'no_model', error: model.error } };

  const pending = (
    await pool.query<PostRow>(
      `select ${POST_COLUMNS} from crm.social_posts
        where calendar_id = $1 and workspace_id = $2 and status = 'draft'
          and (caption is null or caption = '')
        order by slot_date asc, slot_time asc, position asc
        limit $3`,
      [id, user.uid, batch],
    )
  ).rows;
  if (!pending.length) {
    const done = await calendarProgress(user, id);
    return { status: 200, body: { ...done, generated: 0, failed: 0, finished: true } };
  }

  const brandVoice = (calendar.brand_voice ?? {}) as BrandVoice;
  const brief = (calendar.brief ?? {}) as MonthBrief;
  const monthLabel = new Date(calendar.month).toISOString().slice(0, 7);
  const company = {
    nameAr: calendar.name_ar ?? null,
    nameEn: calendar.name_en ?? null,
    regionLabel: calendar.region_label ?? null,
    propertyType: calendar.property_type ?? null,
    roomCount: calendar.room_count ?? null,
  };

  let generated = 0;
  const failures: Array<{ id: string; date: string; code: string; error: string }> = [];
  for (const post of pending) {
    const slot: PlanSlot = {
      position: post.position,
      date: new Date(post.slot_date).toISOString().slice(0, 10),
      time: post.slot_time,
      format: post.format,
      pillar: post.pillar as PlanSlot['pillar'],
      audience: post.audience,
      painKey: post.pain_key,
    };
    const entry: MarketEntry | null = marketEntry(post.pain_key);
    const prompt = buildPostPrompt({
      platform: calendar.platform,
      accountName: calendar.display_name ?? company.nameAr ?? 'الصفحة',
      company,
      brandVoice,
      brief,
      monthLabel,
      slot,
      entry,
    });
    const answer = await chatCompletion({
      key: model.config.key,
      model: model.model.id,
      baseUrl: model.config.baseUrl ?? undefined,
      temperature: 0.6,
      maxTokens: 1400,
      messages: [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user },
      ],
    });
    if (!answer.ok || !answer.text) {
      const error = answer.error ?? 'The model returned nothing.';
      await pool.query(`update crm.social_posts set error = $3, updated_at = now() where id = $1 and workspace_id = $2`, [
        post.id,
        user.uid,
        error.slice(0, 400),
      ]);
      failures.push({ id: post.id, date: slot.date, code: 'model', error });
      continue;
    }
    const supplied = [brief.season, ...(brief.offers ?? []), ...(brief.events ?? []), brief.notes, ...(brandVoice.facts ?? [])]
      .filter(Boolean)
      .join(' ');
    const parsed = parsePostDraft(answer.text, slot, entry, supplied);
    if (!parsed.ok || !parsed.draft) {
      await pool.query(`update crm.social_posts set error = $3, updated_at = now() where id = $1 and workspace_id = $2`, [
        post.id,
        user.uid,
        `${parsed.code ?? 'invalid'}: ${parsed.error ?? ''}`.slice(0, 400),
      ]);
      failures.push({ id: post.id, date: slot.date, code: parsed.code ?? 'invalid', error: parsed.error ?? '' });
      continue;
    }
    const draft = parsed.draft;
    await pool.query(
      `update crm.social_posts
          set headline = $3, caption = $4, hashtags = $5, design_brief = $6::jsonb, video_brief = $7::jsonb,
              error = null, updated_at = now()
        where id = $1 and workspace_id = $2 and status = 'draft'`,
      [
        post.id,
        user.uid,
        draft.headline || null,
        draft.caption,
        draft.hashtags.join(' ') || null,
        JSON.stringify(draft.designBrief),
        JSON.stringify(draft.videoBrief),
      ],
    );
    generated += 1;
  }

  await pool.query(
    `update crm.social_calendars
        set generated = (select count(*)::int from crm.social_posts p
                          where p.calendar_id = $1 and p.workspace_id = $2 and p.caption is not null and p.caption <> ''),
            generated_at = now(), provider_id = $3, model_id = $4, updated_at = now()
      where id = $1 and workspace_id = $2`,
    [id, user.uid, model.providerId, model.model.id],
  );

  const progress = await calendarProgress(user, id);
  return { status: 200, body: { ...progress, generated, failed: failures.length, failures } };
}

export async function calendarProgress(user: AuthUser, id: string): Promise<{ calendarId: string; planned: number; generated: number; finished: boolean }> {
  const row = (
    await getDbPool().query<{ planned: number; generated: number }>(
      `select c.planned,
              (select count(*)::int from crm.social_posts p where p.calendar_id = c.id and p.workspace_id = c.workspace_id and p.caption is not null and p.caption <> '') generated
         from crm.social_calendars c where c.id = $1 and c.workspace_id = $2`,
      [id, user.uid],
    )
  ).rows[0];
  const planned = row?.planned ?? 0;
  const generated = row?.generated ?? 0;
  return { calendarId: id, planned, generated, finished: planned > 0 && generated >= planned };
}

/** The workspace's own model, unless the screen names one. Never a key from the request. */
async function resolveGenerator(
  workspaceId: string,
  providerId: string,
  modelId: string,
): Promise<
  | { ok: true; config: { key: string; baseUrl: string | null }; model: { id: string }; providerId: string }
  | { ok: false; status: number; error: string }
> {
  const pool = getDbPool();
  let chosenProvider = providerId;
  let chosenModel = modelId;
  if (!chosenProvider || !chosenModel) {
    const row = (
      await pool.query<{ provider_id: string | null; model_id: string | null }>(
        `select provider_id, model_id from crm.assistant_settings where workspace_id = $1`,
        [workspaceId],
      )
    ).rows[0];
    const providers = (
      await pool.query<{ id: string; models: unknown }>(
        `select id, models from crm.assistant_providers
          where workspace_id = $1 and enabled = true and key_ciphertext is not null
          order by created_at asc`,
        [workspaceId],
      )
    ).rows;
    const active = providers.find((entry) => entry.id === row?.provider_id) ?? providers[0];
    if (!active) {
      return {
        ok: false,
        status: 409,
        error: 'No assistant provider with a key. Add one in الإعدادات, and the writing uses it.',
      };
    }
    const models = Array.isArray(active.models) ? (active.models as Array<{ id?: string; probe?: { status?: string } }>) : [];
    const usable = models.find((entry) => entry.id && entry.probe?.status === 'ok') ?? models.find((entry) => entry.id);
    if (!usable?.id) {
      return { ok: false, status: 409, error: 'The assistant provider has no model selected yet.' };
    }
    chosenProvider = chosenProvider || active.id;
    chosenModel = chosenModel || usable.id;
  }
  const resolved = await resolveModelForCall(workspaceId, chosenProvider, chosenModel);
  if (!resolved.ok) return { ok: false, status: resolved.status, error: resolved.error };
  return {
    ok: true,
    config: { key: resolved.config.key, baseUrl: resolved.config.baseUrl ?? null },
    model: { id: resolved.model.id },
    providerId: resolved.config.id,
  };
}

/**
 * Edit a post. Allowed until it is published: after that the words are history. An edited post
 * keeps its slot but is marked edited, so the owner can see what he changed.
 */
export async function updatePost(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const id = text(payload.id, 80);
  if (!id) return { status: 400, body: { code: 'no_id', error: 'Which post?' } };
  const existing = (
    await getDbPool().query<PostRow & { row_version: string }>(
      `select ${POST_COLUMNS}, xmin::text as row_version from crm.social_posts where id = $1 and workspace_id = $2`,
      [id, user.uid],
    )
  ).rows[0];
  if (!existing) return { status: 404, body: { code: 'not_found', error: 'No such post.' } };
  if (existing.status === 'published') {
    return { status: 409, body: { code: 'published', error: 'This post is already out; it is not edited.' } };
  }
  if (existing.status === 'publishing') {
    return { status: 409, body: { code: 'publishing', error: 'This post is being published and cannot be edited right now.' } };
  }
  const caption = payload.caption === undefined ? existing.caption : text(payload.caption, 4000);
  const headline = payload.headline === undefined ? existing.headline : text(payload.headline, 200);
  const hashtags = payload.hashtags === undefined ? existing.hashtags : text(payload.hashtags, 600);
  const mediaUrl = payload.mediaUrl === undefined ? existing.media_url : text(payload.mediaUrl, 1200);
  const designBrief = payload.designBrief === undefined ? existing.design_brief : asRecord(payload.designBrief);
  const videoBrief = payload.videoBrief === undefined ? existing.video_brief : asRecord(payload.videoBrief);
  const date = text(payload.date, 10) || new Date(existing.slot_date).toISOString().slice(0, 10);
  const time = text(payload.time, 5) || existing.slot_time;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { status: 400, body: { code: 'bad_date', error: 'The date must be yyyy-mm-dd.' } };
  if (!/^\d{2}:\d{2}$/.test(time)) return { status: 400, body: { code: 'bad_time', error: 'The time must be HH:MM.' } };

  const updateResult = await getDbPool().query(
    `update crm.social_posts
        set headline = $3, caption = $4, hashtags = $5, media_url = $6, design_brief = $7::jsonb,
            video_brief = $8::jsonb, slot_date = $9, slot_time = $10, edited = true,
            status = case when status = 'rejected' then 'draft' else status end, updated_at = now()
      where id = $1 and workspace_id = $2 and status not in ('publishing', 'published')
        and xmin::text = $11
      returning id`,
    [
      id,
      user.uid,
      headline,
      caption,
      hashtags,
      mediaUrl,
      JSON.stringify(designBrief),
      JSON.stringify(videoBrief),
      date,
      time,
      existing.row_version,
    ],
  );
  if (!updateResult.rowCount) {
    return { status: 409, body: { code: 'post_changed', error: 'The post changed while you were editing it. Reload before saving.' } };
  }
  const row = (
    await getDbPool().query<PostRow>(`select ${POST_COLUMNS} from crm.social_posts where id = $1 and workspace_id = $2`, [
      id,
      user.uid,
    ])
  ).rows[0];
  return { status: 200, body: { post: publicPost(row) } };
}

/**
 * The approval. One post, or a whole month at once. A post without words is refused; a post whose
 * format needs a picture is approved without one, because the picture may be designed after the
 * words are agreed - the publish step is what insists on it.
 */
export async function approvePosts(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const ids = Array.isArray(payload.ids) ? payload.ids.map((entry) => text(entry, 80)).filter(Boolean) : [];
  const single = text(payload.id, 80);
  if (single && !ids.includes(single)) ids.push(single);
  const calendarId = text(payload.calendarId, 80);
  const pool = getDbPool();

  if (!ids.length && calendarId) {
    const all = await pool.query<{ id: string }>(
      `select id from crm.social_posts
        where calendar_id = $1 and workspace_id = $2 and status in ('draft', 'in_review')
          and caption is not null and caption <> ''`,
      [calendarId, user.uid],
    );
    ids.push(...all.rows.map((row) => row.id));
  }
  if (!ids.length) return { status: 400, body: { code: 'no_posts', error: 'Nothing to approve.' } };

  const approved: string[] = [];
  const refused: Array<{ id: string; reason: string }> = [];
  for (const id of ids) {
    const row = (
      await pool.query<PostRow & { row_version: string }>(
        `select ${POST_COLUMNS}, xmin::text as row_version from crm.social_posts where id = $1 and workspace_id = $2`,
        [id, user.uid],
      )
    ).rows[0];
    if (!row) {
      refused.push({ id, reason: 'not_found' });
      continue;
    }
    if (row.status !== 'draft' && row.status !== 'in_review') {
      refused.push({ id, reason: row.status === 'published' ? 'published' : row.status === 'publishing' ? 'publishing' : 'invalid_status' });
      continue;
    }
    if (!row.caption || !row.caption.trim()) {
      refused.push({ id, reason: 'empty' });
      continue;
    }
    const updateResult = await pool.query(
      `update crm.social_posts
          set status = 'approved', approved_at = now(), approved_by = $3, updated_at = now()
        where id = $1 and workspace_id = $2 and status in ('draft', 'in_review') and xmin::text = $4
        returning id`,
      [id, user.uid, user.email ?? user.uid, row.row_version],
    );
    if (updateResult.rowCount) approved.push(id);
    else refused.push({ id, reason: 'state_changed' });
  }
  if (calendarId) {
    await pool.query(
      `update crm.social_calendars set status = 'approved', approved_at = now(), updated_at = now()
        where id = $1 and workspace_id = $2`,
      [calendarId, user.uid],
    );
  }
  return { status: 200, body: { approved, refused, count: approved.length } };
}

export async function rejectPost(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const id = text(payload.id, 80);
  if (!id) return { status: 400, body: { code: 'no_id', error: 'Which post?' } };
  const result = await getDbPool().query(
    `update crm.social_posts
        set status = 'rejected', error = $3, updated_at = now()
      where id = $1 and workspace_id = $2 and status in ('draft', 'in_review', 'approved', 'scheduled')
      returning id`,
    [id, user.uid, text(payload.reason, 300) || null],
  );
  if (!result.rowCount) return { status: 409, body: { code: 'not_rejected', error: 'That post cannot be rejected now.' } };
  return { status: 200, body: { rejected: true } };
}

/**
 * Put an approved post on the clock. The instant is computed from the post's own date and time in
 * the account's timezone, so a post scheduled for 19:00 goes out at 19:00 in Cairo.
 */
export async function schedulePost(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const id = text(payload.id, 80);
  if (!id) return { status: 400, body: { code: 'no_id', error: 'Which post?' } };
  const row = (
    await getDbPool().query<PostRow & { timezone: string }>(
      `select ${POST_COLUMNS.split(', ').map((column) => `p.${column}`).join(', ')}, a.timezone
         from crm.social_posts p join crm.social_accounts a on a.id = p.account_id and a.workspace_id = p.workspace_id
        where p.id = $1 and p.workspace_id = $2`,
      [id, user.uid],
    )
  ).rows[0];
  if (!row) return { status: 404, body: { code: 'not_found', error: 'No such post.' } };
  if (row.status !== 'approved' && row.status !== 'scheduled') {
    return { status: 409, body: { code: 'not_approved', error: 'Only an approved post is scheduled.' } };
  }
  const date = new Date(row.slot_date).toISOString().slice(0, 10);
  // The screen sends a number. Read as text it was always empty, so every post was put on Cairo's
  // winter clock whatever the account's timezone was.
  const offset = payload.offsetMinutes == null ? 120 : (num(payload.offsetMinutes) ?? 120);
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = row.slot_time.split(':').map(Number);
  const instant = new Date(Date.UTC(year, month - 1, day, hour, minute) - offset * 60_000);
  const result = await getDbPool().query(
    `update crm.social_posts set status = 'scheduled', scheduled_at = $3, updated_at = now()
      where id = $1 and workspace_id = $2 and status in ('approved', 'scheduled')
      returning id`,
    [id, user.uid, instant.toISOString()],
  );
  if (!result.rowCount) return { status: 409, body: { code: 'not_scheduled', error: 'That post cannot be scheduled now.' } };
  return { status: 200, body: { scheduled: true, at: instant.toISOString() } };
}
