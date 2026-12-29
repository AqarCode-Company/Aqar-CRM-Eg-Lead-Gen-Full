import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';

type PartnerRow = { id: string; name: string; commission_bps: number; is_active: boolean };
export type PartnerAttribution = { partnerId: string; name: string; commissionBps: number };
const toPartner = (row: PartnerRow) => ({
  id: row.id, name: row.name, commissionBps: row.commission_bps, isActive: row.is_active,
});

export async function commercialPartners(user: AuthUser): Promise<DbApiResult> {
  const { rows } = await getDbPool().query<PartnerRow>(
    'select id, name, commission_bps, is_active from crm.commercial_partners where workspace_id = $1 order by name, id',
    [user.uid],
  );
  return { status: 200, body: { partners: rows.map(toPartner) } };
}

export async function saveCommercialPartner(user: AuthUser, input: Record<string, unknown>): Promise<DbApiResult> {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const bps = input.commissionBps;
  if (!name || name.length > 160 || typeof bps !== 'number' || !Number.isInteger(bps) || bps < 0 || bps > 10000) {
    return { status: 400, body: { code: 'invalid_partner', error: 'A name and a commission rate from 0 to 100% are required.' } };
  }
  const id = typeof input.id === 'string' ? input.id : '';
  const active = input.isActive !== false;
  const { rows } = await getDbPool().query<PartnerRow>(
    `insert into crm.commercial_partners (workspace_id, id, name, commission_bps, is_active)
     values ($1,$2,$3,$4,$5)
     on conflict (workspace_id, id) do update set
       name = excluded.name, commission_bps = excluded.commission_bps, is_active = excluded.is_active
     returning id, name, commission_bps, is_active`,
    [user.uid, id || randomUUID(), name, bps, active],
  );
  return { status: 200, body: { partner: toPartner(rows[0]) } };
}

/** Snapshot the agreement at issuance. A proposal alone never earns a commission. */
export async function attributeProposal(client: PoolClient, workspace: string, proposal: string, partner: string): Promise<PartnerAttribution | null> {
  const found = await client.query<PartnerRow>(
    'select id, name, commission_bps, is_active from crm.commercial_partners where workspace_id = $1 and id = $2 for share',
    [workspace, partner],
  );
  const row = found.rows[0];
  if (!row?.is_active) return null;
  await client.query(
    `insert into crm.proposal_partner_attributions
      (workspace_id, proposal_id, partner_id, partner_name, commission_bps, attributed_at)
     values ($1,$2,$3,$4,$5,now())`,
    [workspace, proposal, row.id, row.name, row.commission_bps],
  );
  return { partnerId: row.id, name: row.name, commissionBps: row.commission_bps };
}

export async function proposalAttributions(workspace: string, ids: string[]): Promise<Map<string, PartnerAttribution>> {
  if (!ids.length) return new Map();
  const { rows } = await getDbPool().query<{
    proposal_id: string; partner_id: string; partner_name: string; commission_bps: number;
  }>(
    `select proposal_id, partner_id, partner_name, commission_bps from crm.proposal_partner_attributions
      where workspace_id = $1 and proposal_id = any($2::text[])`, [workspace, ids],
  );
  return new Map(rows.map((row) => [row.proposal_id, {
    partnerId: row.partner_id, name: row.partner_name, commissionBps: row.commission_bps,
  }]));
}
