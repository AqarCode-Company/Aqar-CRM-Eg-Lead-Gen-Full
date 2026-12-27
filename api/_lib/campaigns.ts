/**
 * Campaigns: the profile, the target list, the sequence, and the owner's approval.
 *
 * The scoring itself is not here. It lives in apps/growth-operations/features/crm/icp.ts, so the
 * list the composer shows and the list it saves come from the same arithmetic. This module hands
 * the composer the raw signals it scores, and stores the result the owner approves — it never
 * decides who is in the list on its own.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';
import { scopeClauses } from './scope.js';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function num(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Every company's signals, for the composer to score. One row per live company: 1,755 rows of
 * small fields, which is cheaper than scoring on the server and keeps one implementation of the
 * rules in the browser and in the tests.
 */
export async function campaignSignals(user: AuthUser, body: unknown = {}): Promise<DbApiResult> {
  // The audience is drawn from the market and place the campaign is for (BR-68), none meaning all.
  const params: unknown[] = [user.uid];
  const clauses = scopeClauses(asRecord(body), 'c', (value) => `$${params.push(value)}`);
  const result = await getDbPool().query(
    `select c.id, c.name_ar, c.property_type, c.region_label, c.website_status, c.website, c.phone, c.email, c.notes
       from crm.companies c
      where ${['c.workspace_id = $1', 'c.is_deleted = false', ...clauses].join(' and ')}
      order by c.name_ar`,
    params,
  );
  return { status: 200, body: { companies: result.rows, count: result.rows.length } };
}

export async function listIcpProfiles(user: AuthUser): Promise<DbApiResult> {
  const result = await getDbPool().query(
    `select id, name, profile, created_at, updated_at from crm.icp_profiles
      where workspace_id = $1 order by updated_at desc`,
    [user.uid],
  );
  return { status: 200, body: { profiles: result.rows } };
}

export async function saveIcpProfile(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const name = text(payload.name).slice(0, 120);
  if (!name) return { status: 400, body: { code: 'no_name', error: 'Give the profile a name.' } };
  const profile = asRecord(payload.profile);
  const id = text(payload.id) || randomUUID();
  const result = await getDbPool().query(
    `insert into crm.icp_profiles (id, workspace_id, name, profile)
     values ($1, $2, $3, $4::jsonb)
     on conflict (id) do update
        set name = excluded.name, profile = excluded.profile, updated_at = now()
        where crm.icp_profiles.workspace_id = $2
     returning id, name, profile`,
    [id, user.uid, name, JSON.stringify(profile)],
  );
  if (!result.rowCount) return { status: 404, body: { code: 'not_found', error: 'No such profile.' } };
  return { status: 200, body: { profile: result.rows[0] } };
}

export async function deleteIcpProfile(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const id = text(asRecord(body).id);
  if (!id) return { status: 400, body: { code: 'no_id', error: 'Which profile?' } };
  const result = await getDbPool().query('delete from crm.icp_profiles where id = $1 and workspace_id = $2', [id, user.uid]);
  return { status: result.rowCount ? 200 : 404, body: { deleted: Boolean(result.rowCount) } };
}

const CHANNELS = ['email', 'whatsapp', 'call'];
const REGISTERS = ['casual', 'formal'];
const TIERS = ['A', 'B', 'C'];

interface StepInput {
  position: number;
  channel: string;
  register: string;
  subject: string | null;
  body: string;
  waitDays: number;
}

interface TargetInput {
  companyId: string;
  channel: string;
  address: string | null;
  domain: string | null;
  tier: string;
  score: number;
  reasons: unknown[];
}

/** Create or update a draft campaign with its steps and targets, in one transaction. */
export async function saveCampaign(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = asRecord(body);
  const name = text(payload.name).slice(0, 160);
  if (!name) return { status: 400, body: { code: 'no_name', error: 'Give the campaign a name.' } };

  const stepsRaw = Array.isArray(payload.steps) ? (payload.steps as unknown[]) : [];
  const steps: StepInput[] = [];
  for (const [index, raw] of stepsRaw.entries()) {
    const step = asRecord(raw);
    const channel = text(step.channel);
    const register = text(step.register) || 'casual';
    const bodyText = typeof step.body === 'string' ? step.body : '';
    if (!CHANNELS.includes(channel)) {
      return { status: 400, body: { code: 'bad_channel', error: `Step ${index + 1} needs a channel.` } };
    }
    if (!REGISTERS.includes(register)) {
      return { status: 400, body: { code: 'bad_register', error: `Step ${index + 1} needs a register.` } };
    }
    if (!bodyText.trim()) {
      return { status: 400, body: { code: 'empty_body', error: `Step ${index + 1} has no text.` } };
    }
    steps.push({
      position: index,
      channel,
      register,
      subject: text(step.subject).slice(0, 300) || null,
      body: bodyText.slice(0, 20000),
      waitDays: Math.max(0, Math.min(60, num(step.waitDays) ?? 3)),
    });
  }
  if (!steps.length) return { status: 400, body: { code: 'no_steps', error: 'A campaign needs at least one step.' } };

  const targetsRaw = Array.isArray(payload.targets) ? (payload.targets as unknown[]) : [];
  // Enforce the audience ceiling on the server as well as in the composer. Clients are not
  // trusted to preserve the visible selection, and truncating here would silently drop recipients.
  const MAX_CAMPAIGN_TARGETS = 1000;
  if (targetsRaw.length > MAX_CAMPAIGN_TARGETS) {
    return {
      status: 400,
      body: {
        code: 'too_many_targets',
        error: `A campaign can contain at most ${MAX_CAMPAIGN_TARGETS} targets. Remove some targets and save again.`,
        maxTargets: MAX_CAMPAIGN_TARGETS,
        requestedTargets: targetsRaw.length,
      },
    };
  }
  const targets: TargetInput[] = [];
  for (const raw of targetsRaw) {
    const target = asRecord(raw);
    const companyId = text(target.companyId);
    const channel = text(target.channel);
    const tier = text(target.tier).toUpperCase();
    if (!companyId || !CHANNELS.includes(channel) || !TIERS.includes(tier)) {
      return {
        status: 400,
        body: { code: 'bad_target', error: 'Every campaign target needs a company, supported channel, and tier.' },
      };
    }
    const address = text(target.address) || null;
    targets.push({
      companyId,
      channel,
      address,
      domain: address && channel === 'email' ? address.split('@')[1]?.toLowerCase() ?? null : null,
      tier,
      score: Math.round(num(target.score) ?? 0),
      reasons: Array.isArray(target.reasons) ? (target.reasons as unknown[]).slice(0, 20) : [],
    });
  }
  if (!targets.length) return { status: 400, body: { code: 'no_targets', error: 'A campaign needs at least one company.' } };

  const settings = asRecord(payload.settings);
  const countryCode = text(payload.countryCode).toUpperCase() || null;
  const timezone = text(payload.timezone) || 'Africa/Cairo';
  const icp = asRecord(payload.icp);
  const offer = asRecord(payload.offer);
  const id = text(payload.id) || randomUUID();

  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const existing = await client.query(
      'select id, status from crm.campaigns where id = $1 and workspace_id = $2 for update',
      [id, user.uid],
    );
    if (existing.rowCount && existing.rows[0].status !== 'draft') {
      await client.query('rollback');
      return {
        status: 409,
        body: { code: 'not_draft', error: 'An approved campaign is not edited; make a new one.' },
      };
    }

    // A client-side composer is not an authorization boundary. Lock and verify every
    // distinct target company in this workspace before writing any campaign data.
    const requestedCompanyIds = [...new Set(targets.map((target) => target.companyId))];
    const ownedCompanies = await client.query<{ id: string }>(
      `select id from crm.companies
        where workspace_id = $1 and is_deleted = false and id = any($2::text[])
        for share`,
      [user.uid, requestedCompanyIds],
    );
    const ownedCompanyIds = new Set(ownedCompanies.rows.map((row) => row.id));
    const invalidCompanyIds = requestedCompanyIds.filter((companyId) => !ownedCompanyIds.has(companyId));
    if (invalidCompanyIds.length) {
      await client.query('rollback');
      return {
        status: 400,
        body: {
          code: 'invalid_targets',
          error: 'Every target company must be active and belong to your workspace.',
          invalidCompanyIds,
        },
      };
    }

    const savedCampaign = await client.query<{ id: string }>(
      `insert into crm.campaigns (id, workspace_id, name, status, icp, settings, country_code, timezone, goal)
       values ($1, $2, $3, 'draft', $4::jsonb, $5::jsonb, $6, $7, $8)
       on conflict (id) do update
          set name = excluded.name, icp = excluded.icp, settings = excluded.settings,
              country_code = excluded.country_code, timezone = excluded.timezone,
              goal = excluded.goal, updated_at = now()
          where crm.campaigns.workspace_id = $2 and crm.campaigns.status = 'draft'
       returning id`,
      [
        id,
        user.uid,
        name,
        JSON.stringify({ ...icp, offer }),
        JSON.stringify(settings),
        countryCode,
        timezone,
        text(payload.goal).slice(0, 400) || null,
      ],
    );
    if (!savedCampaign.rowCount) {
      await client.query('rollback');
      return {
        status: 409,
        body: { code: 'campaign_conflict', error: 'This campaign ID is unavailable in your workspace.' },
      };
    }
    await client.query('delete from crm.campaign_steps where campaign_id = $1 and workspace_id = $2', [id, user.uid]);
    for (const step of steps) {
      await client.query(
        `insert into crm.campaign_steps (id, workspace_id, campaign_id, position, channel, register, subject, body, wait_days)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [randomUUID(), user.uid, id, step.position, step.channel, step.register, step.subject, step.body, step.waitDays],
      );
    }
    await client.query('delete from crm.campaign_targets where campaign_id = $1 and workspace_id = $2', [id, user.uid]);
    for (const target of targets) {
      await client.query(
        `insert into crm.campaign_targets
           (id, workspace_id, campaign_id, company_id, channel, address, domain, tier, score, reasons)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
         on conflict (campaign_id, company_id, channel) do nothing`,
        [
          randomUUID(),
          user.uid,
          id,
          target.companyId,
          target.channel,
          target.address,
          target.domain,
          target.tier,
          target.score,
          JSON.stringify(target.reasons),
        ],
      );
    }
    await client.query('commit');
    return { status: 200, body: { id, steps: steps.length, targets: targets.length } };
  } catch (err) {
    await client.query('rollback').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function listCampaigns(user: AuthUser, body: unknown = {}): Promise<DbApiResult> {
  // A campaign is in a market and place when one of the companies it reaches is (BR-68).
  const params: unknown[] = [user.uid];
  const clauses = scopeClauses(asRecord(body), 'co', (value) => `$${params.push(value)}`);
  const inScope = clauses.length
    ? `and exists (select 1 from crm.campaign_targets st
                    join crm.companies co on co.workspace_id = st.workspace_id and co.id = st.company_id
                   where st.workspace_id = c.workspace_id and st.campaign_id = c.id and ${clauses.join(' and ')})`
    : '';
  const result = await getDbPool().query(
    `select c.id, c.name, c.status, c.country_code, c.timezone, c.created_at, c.updated_at,
            (select count(*)::int from crm.campaign_targets t where t.campaign_id = c.id and t.workspace_id = c.workspace_id) targets,
            (select count(*)::int from crm.campaign_steps s where s.campaign_id = c.id and s.workspace_id = c.workspace_id) steps
       from crm.campaigns c where c.workspace_id = $1 ${inScope} order by c.updated_at desc limit 50`,
    params,
  );
  return { status: 200, body: { campaigns: result.rows } };
}

export async function getCampaign(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const id = text(asRecord(body).id);
  if (!id) return { status: 400, body: { code: 'no_id', error: 'Which campaign?' } };
  const pool = getDbPool();
  const campaign = (
    await pool.query('select * from crm.campaigns where id = $1 and workspace_id = $2', [id, user.uid])
  ).rows[0];
  if (!campaign) return { status: 404, body: { code: 'not_found', error: 'No such campaign.' } };
  const steps = (
    await pool.query(
      'select * from crm.campaign_steps where campaign_id = $1 and workspace_id = $2 order by position',
      [id, user.uid],
    )
  ).rows;
  const mismatches = await pool.query<{ count: number }>(
    `select count(*)::int as count
       from crm.campaign_targets t
       left join crm.companies c
         on c.id = t.company_id
        and c.workspace_id = t.workspace_id
        and c.is_deleted = false
       left join crm.contacts ct
         on ct.id = t.contact_id
        and ct.workspace_id = t.workspace_id
        and ct.company_id = t.company_id
        and ct.is_deleted = false
      where t.campaign_id = $1 and t.workspace_id = $2
        and (c.id is null or (t.contact_id is not null and ct.id is null))`,
    [id, user.uid],
  );
  if (mismatches.rows[0]?.count) {
    console.warn('campaign target ownership mismatch', {
      campaignId: id,
      workspaceId: user.uid,
      count: mismatches.rows[0].count,
    });
  }
  const targets = (
    await pool.query(
      `select t.id, t.workspace_id, t.campaign_id,
              case when c.id is null then null else t.company_id end as company_id,
              case when c.id is not null and (t.contact_id is null or ct.id is not null) then t.contact_id end as contact_id,
              t.channel,
              case when c.id is not null and (t.contact_id is null or ct.id is not null) then t.address end as address,
              case when c.id is not null and (t.contact_id is null or ct.id is not null) then t.domain end as domain,
              t.tier, t.score,
              t.reasons, t.status, t.created_at, c.name_ar
         from crm.campaign_targets t
         left join crm.companies c
           on c.id = t.company_id
          and c.workspace_id = t.workspace_id
          and c.is_deleted = false
         left join crm.contacts ct
           on ct.id = t.contact_id
          and ct.workspace_id = t.workspace_id
          and ct.company_id = t.company_id
          and ct.is_deleted = false
        where t.campaign_id = $1 and t.workspace_id = $2
        order by t.tier, t.score desc`,
      [id, user.uid],
    )
  ).rows;
  return { status: 200, body: { campaign, steps, targets } };
}

/** The owner's press. A campaign only runs once he approves it, and only with steps and targets. */
export async function approveCampaign(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const id = text(asRecord(body).id);
  if (!id) return { status: 400, body: { code: 'no_id', error: 'Which campaign?' } };
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const campaign = await client.query<{ status: string }>(
      'select status from crm.campaigns where id = $1 and workspace_id = $2 for update',
      [id, user.uid],
    );
    if (!campaign.rowCount) {
      await client.query('rollback');
      return { status: 404, body: { code: 'not_found', error: 'No such campaign.' } };
    }
    if (campaign.rows[0].status !== 'draft') {
      await client.query('rollback');
      return { status: 409, body: { code: 'not_draft', error: 'This campaign is not a draft.' } };
    }

    const counts = (
      await client.query(
        `select (select count(*)::int from crm.campaign_steps where campaign_id = $1 and workspace_id = $2) steps,
                (select count(*)::int from crm.campaign_targets where campaign_id = $1 and workspace_id = $2) targets`,
        [id, user.uid],
      )
    ).rows[0];
    if (!counts.steps || !counts.targets) {
      await client.query('rollback');
      return { status: 400, body: { code: 'incomplete', error: 'A campaign needs at least one step and one company.' } };
    }

    // Lock target and company rows while validating. FOR SHARE blocks concurrent
    // soft-delete/ownership updates until this approval transaction commits.
    const validTargets = await client.query<{ id: string; contact_id: string | null }>(
      `select t.id, t.contact_id
         from crm.campaign_targets t
         join crm.companies c
           on c.id = t.company_id
          and c.workspace_id = t.workspace_id
          and c.is_deleted = false
        where t.campaign_id = $1 and t.workspace_id = $2
        for update of t
        for share of c`,
      [id, user.uid],
    );
    const contactCount = validTargets.rows.filter((target) => target.contact_id !== null).length;
    const validContacts = await client.query<{ id: string }>(
      `select ct.id
         from crm.campaign_targets t
         join crm.contacts ct
           on ct.id = t.contact_id
          and ct.workspace_id = t.workspace_id
          and ct.company_id = t.company_id
          and ct.is_deleted = false
        where t.campaign_id = $1 and t.workspace_id = $2 and t.contact_id is not null
        for share of ct`,
      [id, user.uid],
    );
    if (validTargets.rowCount !== counts.targets || validContacts.rowCount !== contactCount) {
      await client.query('rollback');
      return {
        status: 409,
        body: { code: 'invalid_targets', error: 'Campaign targets must reference active companies and contacts in your workspace.' },
      };
    }

    const result = await client.query(
      `update crm.campaigns set status = 'approved', started_at = coalesce(started_at, now()), updated_at = now()
        where id = $1 and workspace_id = $2 and status = 'draft'
        returning id, status`,
      [id, user.uid],
    );
    if (!result.rowCount) {
      await client.query('rollback');
      return { status: 409, body: { code: 'not_draft', error: 'This campaign is not a draft.' } };
    }
    await client.query('commit');
    return { status: 200, body: { id, status: 'approved', steps: counts.steps, targets: counts.targets } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** The market comparison an offer cites: competitor prices, each with the page it was read from. */
export async function offerSources(user: AuthUser): Promise<DbApiResult> {
  const result = await getDbPool().query(
    `select o.id, coalesce(c.display_name, c.name_ar, c.name_en) competitor, o.package_name,
            o.amount_min, o.amount_max, o.currency, o.billing_period, o.source_url, o.observed_at,
            o.verification_status
       from crm.competitor_pricing_observations o
       join crm.competitors c on c.id = o.competitor_id and c.workspace_id = o.workspace_id
      where o.workspace_id = $1
      order by o.observed_at desc
      limit 50`,
    [user.uid],
  );
  return { status: 200, body: { sources: result.rows, count: result.rows.length } };
}
