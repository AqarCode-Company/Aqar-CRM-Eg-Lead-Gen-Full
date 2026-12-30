import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { validNativeCatalogInput, type NativeCommercialEntry } from '../../packages/contracts/src/commercial-catalog.js';
import type { QuoteSnapshot } from './commercialQuote.js';

type NativeRow = { id: string; kind: NativeCommercialEntry['kind']; name_ar: string; name_en: string;
  price_egp: string; billing_unit: NativeCommercialEntry['unit'] };

export async function createNativeCommercialEntry(user: AuthUser, input: Record<string, unknown>): Promise<DbApiResult> {
  if (!validNativeCatalogInput(input)) return { status: 400, body: { code: 'invalid_catalog', error: 'Invalid catalog entry.' } };
  const client = await getDbPool().connect();
  const id = randomUUID();
  try {
    await client.query('begin');
    await client.query(`insert into crm.commercial_catalog_entries
      (id, workspace_id, kind, name_ar, name_en, price_egp, billing_unit)
      values ($1,$2,$3,$4,$5,$6,$7)`,
    [id, user.uid, input.kind, (input.nameAr as string).trim(), (input.nameEn as string).trim(), input.priceEgp, input.unit]);
    await client.query(`insert into crm.audit_logs
      (id, workspace_id, actor_type, actor_label, action, entity, entity_id, previous_values, new_values, changed_fields)
      values ($1,$2,'user',$3,'commercial_catalog_create','commercial_catalog_entry',$4,'{}'::jsonb,$5::jsonb,$6)`,
    [randomUUID(), user.uid, user.email ?? user.uid, id, JSON.stringify(input), ['kind', 'name_ar', 'name_en', 'price_egp', 'billing_unit']]);
    await client.query('commit');
    return { status: 200, body: { catalogEntry: { id } } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally { client.release(); }
}

export async function nativeCommercialEntries(client: PoolClient, workspaceId: string, ids: readonly string[]): Promise<NativeCommercialEntry[] | null> {
  if (!ids.length || ids.length > 30 || new Set(ids).size !== ids.length) return null;
  const result = await client.query<NativeRow>(`select id, kind, name_ar, name_en, price_egp, billing_unit
    from crm.commercial_catalog_entries where workspace_id = $1 and id = any($2::text[]) and source_id is null`, [workspaceId, ids]);
  const rows = new Map(result.rows.map(row => [row.id, row]));
  if (ids.some(id => !rows.has(id))) return null;
  return ids.map(id => {
    const row = rows.get(id)!;
    return { id, kind: row.kind, sourceId: null, nameAr: row.name_ar, nameEn: row.name_en,
      priceEgp: Number(row.price_egp), unit: row.billing_unit };
  });
}

export function nativeCatalogQuoteMatches(quote: QuoteSnapshot, entries: readonly NativeCommercialEntry[], language: 'ar' | 'en'): boolean {
  return quote.lines.length === entries.length && entries.every((entry, index) => {
    const line = quote.lines[index];
    return line?.id === `catalog:${entry.id}` && line.kind === (index === 0 ? 'tier' : 'catalog')
      && line.label === (language === 'ar' ? entry.nameAr : entry.nameEn)
      && line.amount === entry.priceEgp && line.unit === entry.unit;
  });
}

export function catalogIdsFromQuote(quote: QuoteSnapshot): string[] {
  // Older proposals may contain an empty quote snapshot from before line items were recorded.
  const lines = Array.isArray(quote?.lines) ? quote.lines : [];
  return lines.filter(line => (line.kind === 'tier' || line.kind === 'catalog') && line.id.startsWith('catalog:'))
    .map(line => line.id.slice('catalog:'.length));
}

export async function replaceProposalCatalogLines(client: PoolClient, workspaceId: string, proposalId: string, ids: readonly string[]): Promise<void> {
  await client.query('delete from crm.commercial_proposal_catalog_lines where workspace_id = $1 and proposal_id = $2', [workspaceId, proposalId]);
  if (ids.length) await client.query(`insert into crm.commercial_proposal_catalog_lines (workspace_id, proposal_id, catalog_entry_id, position)
    select $1, $2, item, (ordinality - 1)::int from unnest($3::text[]) with ordinality as x(item, ordinality)`, [workspaceId, proposalId, ids]);
}
