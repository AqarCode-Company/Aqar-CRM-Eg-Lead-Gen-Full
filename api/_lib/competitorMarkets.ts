/**
 * Which markets a competitor works in (migration 0063, BR-71).
 *
 * A market is any row of the market tree. The header narrows competitors through these rows; one with
 * none is listed under every market, so the set is what someone stated, never a guess. The whole set is
 * written at once, in one transaction with its audit record, and every row is the caller's workspace's.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

const MAX_MARKETS = 20;

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const text = (value: unknown): string => (typeof value === 'string' && value.length <= 200 ? value.trim() : '');
const fail = (status: number, error: string, code: string): DbApiResult => ({ status, body: { code, error } });

export interface CompetitorMarket {
  id: string;
  nameAr: string;
  nameEn: string;
  level: string;
}

/** The markets recorded for a competitor, in the tree's order. */
export async function competitorMarkets(workspaceId: string, competitorId: string): Promise<CompetitorMarket[]> {
  const rows = await getDbPool().query<CompetitorMarket>(
    `select s.id, s.name_ar as "nameAr", s.name_en as "nameEn", s.level
       from crm.competitor_markets cm
       join crm.sectors s on s.workspace_id = cm.workspace_id and s.id = cm.sector_id
      where cm.workspace_id = $1 and cm.competitor_id = $2
      order by s.sort_order nulls last, s.name_ar`,
    [workspaceId, competitorId],
  );
  return rows.rows;
}

/** Replace the markets of one competitor with the set given; an empty set clears them. */
export async function competitorMarketsSet(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const payload = asRecord(body);
  const competitorId = text(payload.competitorId);
  if (!competitorId) return fail(400, 'Which competitor?', 'no_competitor');
  if (!Array.isArray(payload.sectorIds)) return fail(400, 'Send the markets as a list.', 'bad_markets');
  const sectorIds = [...new Set(payload.sectorIds.map(text).filter(Boolean))];
  if (sectorIds.length > MAX_MARKETS) return fail(400, `At most ${MAX_MARKETS} markets.`, 'too_many_markets');
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;

  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    // The lock puts two saves of one competitor in order, so the audit record says what each replaced.
    const competitor = await client.query(
      'select 1 from crm.competitors where workspace_id = $1 and id = $2 and is_deleted = false for update',
      [user.uid, competitorId],
    );
    if (!competitor.rowCount) {
      await client.query('rollback');
      return fail(404, 'No such competitor.', 'not_found');
    }
    const known = await client.query<{ id: string }>(
      'select id from crm.sectors where workspace_id = $1 and id = any($2::text[])',
      [user.uid, sectorIds],
    );
    if (known.rowCount !== sectorIds.length) {
      await client.query('rollback');
      return fail(400, 'One of the markets is not in this workspace.', 'bad_market');
    }
    const before = await client.query<{ sector_id: string }>(
      'select sector_id from crm.competitor_markets where workspace_id = $1 and competitor_id = $2 order by sector_id',
      [user.uid, competitorId],
    );
    await client.query('delete from crm.competitor_markets where workspace_id = $1 and competitor_id = $2', [
      user.uid,
      competitorId,
    ]);
    if (sectorIds.length) {
      await client.query(
        `insert into crm.competitor_markets (workspace_id, competitor_id, sector_id)
         select $1, $2, unnest($3::text[])`,
        [user.uid, competitorId, sectorIds],
      );
    }
    await client.query(
      `insert into crm.audit_logs
         (id, workspace_id, actor_type, actor_label, action, entity, entity_id, previous_values, new_values, changed_fields)
       values ($1, $2, 'user', $3, 'competitor.markets_set', 'competitor', $4, $5::jsonb, $6::jsonb, array['markets'])`,
      [
        randomUUID(),
        user.uid,
        user.email ?? user.uid,
        competitorId,
        JSON.stringify({ markets: before.rows.map((row) => row.sector_id) }),
        JSON.stringify({ markets: [...sectorIds].sort() }),
      ],
    );
    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  return { status: 200, body: { markets: await competitorMarkets(user.uid, competitorId) } };
}
