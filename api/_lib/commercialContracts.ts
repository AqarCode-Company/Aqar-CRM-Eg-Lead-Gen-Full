import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';

export type ContractVersion = {
  version: number; scope: string; terms: string; amountPiasters: number; acceptanceReference: string | null; acceptedAt: string | null;
};
export type ContractChange = {
  id: string; baseVersion: number; scope: string; terms: string; amountPiasters: number; reason: string;
  status: 'pending' | 'internal_approved' | 'approved' | 'rejected'; decisionReference: string | null;
};
export type CommercialContract = { id: string; currentVersion: number; versions: ContractVersion[]; changes: ContractChange[] };
const fail = (status: number, code: string, error: string): DbApiResult => ({ status, body: { code, error } });
const text = (value: unknown, max: number) => typeof value === 'string' && value.trim().length <= max ? value.trim() : '';
function amount(value: unknown): number | null {
  const raw = text(value, 13);
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(raw)) return null;
  const [whole, fraction = ''] = raw.split('.');
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return result <= 999999999999 ? result : null;
}

type VersionRow = { version: number; scope_text: string; terms_text: string; amount_piasters: string;
  acceptance_reference: string | null; accepted_at: Date | null };
type ChangeRow = { id: string; base_version: number; scope_text: string; terms_text: string; amount_piasters: string;
  reason: string; status: ContractChange['status']; decision_reference: string | null };

export async function readCommercialContract(workspace: string, proposal: string, client?: PoolClient): Promise<CommercialContract | null> {
  const pool = client ?? getDbPool();
  const found = await pool.query<{ id: string; current_version: number }>(
    'select id, current_version from crm.commercial_contracts where workspace_id = $1 and proposal_id = $2', [workspace, proposal],
  );
  const contract = found.rows[0];
  if (!contract) return null;
  const versions = await pool.query<VersionRow>(
    'select * from crm.commercial_contract_versions where workspace_id = $1 and contract_id = $2 order by version', [workspace, contract.id],
  );
  const changes = await pool.query<ChangeRow>(
    'select * from crm.contract_change_requests where workspace_id = $1 and contract_id = $2 order by created_at, id', [workspace, contract.id],
  );
  return { id: contract.id, currentVersion: contract.current_version,
    versions: versions.rows.map((row) => ({ version: row.version, scope: row.scope_text, terms: row.terms_text,
      amountPiasters: Number(row.amount_piasters), acceptanceReference: row.acceptance_reference, acceptedAt: row.accepted_at?.toISOString() ?? null })),
    changes: changes.rows.map((row) => ({ id: row.id, baseVersion: row.base_version, scope: row.scope_text, terms: row.terms_text,
      amountPiasters: Number(row.amount_piasters), reason: row.reason, status: row.status, decisionReference: row.decision_reference })) };
}

async function insertVersion(client: PoolClient, workspace: string, id: string, version: number,
  scope: string, terms: string, total: number, reference: string) {
  await client.query(
    `insert into crm.commercial_contract_versions
      (workspace_id, contract_id, version, scope_text, terms_text, amount_piasters, acceptance_reference, accepted_at)
     values ($1,$2,$3,$4,$5,$6,$7,now())`, [workspace, id, version, scope, terms, total, reference],
  );
}

/** Record an agreed contract or a reviewed scope change. Acceptance is entered by an operator. */
export async function writeCommercialContract(user: AuthUser, input: Record<string, unknown>): Promise<DbApiResult> {
  const proposal = text(input.proposalId, 80), operation = text(input.operation, 30);
  if (!proposal || !['create', 'request', 'internal_approve', 'approve', 'reject'].includes(operation)) {
    return fail(400, 'invalid_contract', 'A proposal and contract operation are required.');
  }
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const held = await client.query<{ status: string; currency: string; total_egp: string }>(
      'select status, currency, total_egp from crm.commercial_proposals where workspace_id = $1 and id = $2 for update',
      [user.uid, proposal],
    );
    const p = held.rows[0];
    if (!p || p.status !== 'accepted' || p.currency !== 'EGP') {
      await client.query('rollback'); return fail(409, 'not_accepted', 'An accepted EGP proposal is required.');
    }
    const found = await client.query<{ id: string; current_version: number }>(
      'select id, current_version from crm.commercial_contracts where workspace_id = $1 and proposal_id = $2 for update',
      [user.uid, proposal],
    );
    const contract = found.rows[0];
    const scope = text(input.scope, 20000), terms = text(input.terms, 20000);
    const reference = text(input.reference, 120), reason = text(input.reason, 2000);
    if (operation === 'create') {
      if (contract) { await client.query('rollback'); return fail(409, 'contract_exists', 'This proposal already has a contract.'); }
      if (!scope || !terms || !reference) { await client.query('rollback'); return fail(400, 'missing_terms', 'Scope, terms and acceptance reference are required.'); }
      const id = randomUUID();
      await client.query(`insert into crm.commercial_contracts (workspace_id, id, proposal_id, status, current_version)
        values ($1,$2,$3,'active',1)`, [user.uid, id, proposal]);
      await insertVersion(client, user.uid, id, 1, scope, terms, Math.round(Number(p.total_egp) * 100), reference);
    } else {
      if (!contract) { await client.query('rollback'); return fail(404, 'no_contract', 'No contract exists.'); }
      if (operation === 'request') {
        const total = amount(input.amount);
        if (!scope || !terms || !reason || total === null) {
          await client.query('rollback'); return fail(400, 'invalid_change', 'Scope, terms, reason and the new total are required.');
        }
        await client.query(`insert into crm.contract_change_requests
          (workspace_id, id, contract_id, base_version, scope_text, terms_text, amount_piasters, reason, status)
          values ($1,$2,$3,$4,$5,$6,$7,$8,'pending')`,
        [user.uid, randomUUID(), contract.id, contract.current_version, scope, terms, total, reason]);
      } else {
        const changeId = text(input.changeId, 80);
        const changes = await client.query<ChangeRow>(
          'select * from crm.contract_change_requests where workspace_id = $1 and contract_id = $2 and id = $3 for update',
          [user.uid, contract.id, changeId],
        );
        const change = changes.rows[0];
        if (!change || !['pending', 'internal_approved'].includes(change.status)) {
          await client.query('rollback'); return fail(409, 'change_not_open', 'The change is not open.');
        }
        if (operation === 'internal_approve') {
          if (change.status !== 'pending' || change.base_version !== contract.current_version) {
            await client.query('rollback'); return fail(409, 'stale_change', 'The change is no longer current.');
          }
          await client.query(`update crm.contract_change_requests set status = 'internal_approved',
            internal_approved_by = $3, internal_approved_at = now() where workspace_id = $1 and id = $2`,
          [user.uid, changeId, user.uid]);
        } else {
          if (!reference) { await client.query('rollback'); return fail(400, 'reference_required', 'A decision reference is required.'); }
          if (operation === 'approve') {
            if (change.status !== 'internal_approved' || change.base_version !== contract.current_version) {
              await client.query('rollback'); return fail(409, 'stale_change', 'Internal approval and the current version are required.');
            }
            const version = contract.current_version + 1;
            await insertVersion(client, user.uid, contract.id, version, change.scope_text, change.terms_text, Number(change.amount_piasters), reference);
            await client.query('update crm.commercial_contracts set current_version = $3 where workspace_id = $1 and id = $2',
              [user.uid, contract.id, version]);
          }
          await client.query(`update crm.contract_change_requests set status = $3, decision_reference = $4, decided_at = now()
            where workspace_id = $1 and id = $2`, [user.uid, changeId, operation === 'approve' ? 'approved' : 'rejected', reference]);
        }
      }
    }
    await client.query('commit');
    return { status: 200, body: { contract: await readCommercialContract(user.uid, proposal, client) } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally { client.release(); }
}
