import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';

export type CommercialDocumentKind = 'invoice' | 'receipt' | 'refund_receipt';
export type CommercialDocument = {
  id: string; proposalId: string; kind: CommercialDocumentKind; number: string;
  collectionEntryId: string | null; invoiceId: string | null; issuedAt: string;
  changeRequestId?: string | null;
  snapshot: {
    clientName: string; proposalReference: string | null; currency: string; language: 'ar' | 'en';
    amountPiasters: number; discountPiasters: number; lines: Array<{ id: string; label: string; amount: number; kind: string; unit?: string }>;
    vatRatePercent: number | null; vatRegistrationNumber: string | null; transactionReference: string | null;
  };
};
type DocumentRow = {
  id: string; proposal_id: string; kind: CommercialDocumentKind; number: string; collection_entry_id: string | null;
  invoice_id: string | null; change_request_id: string | null; issued_at: Date; snapshot: CommercialDocument['snapshot'];
};
const columns = 'id, proposal_id, kind, number, collection_entry_id, invoice_id, change_request_id, issued_at, snapshot';
const toDocument = (row: DocumentRow): CommercialDocument => ({
  id: row.id, proposalId: row.proposal_id, kind: row.kind, number: row.number, collectionEntryId: row.collection_entry_id,
  invoiceId: row.invoice_id, issuedAt: row.issued_at.toISOString(), snapshot: row.snapshot,
  changeRequestId: row.change_request_id,
});
const fail = (status: number, code: string, error: string): DbApiResult => ({ status, body: { code, error } });

export async function listCommercialDocuments(workspace: string, proposal: string): Promise<CommercialDocument[]> {
  const { rows } = await getDbPool().query<DocumentRow>(
    `select ${columns} from crm.commercial_documents where workspace_id = $1 and proposal_id = $2 order by issued_at, id`,
    [workspace, proposal],
  );
  return rows.map(toDocument);
}

export async function getCommercialDocument(workspace: string, proposal: string, id: string): Promise<CommercialDocument | null> {
  const { rows } = await getDbPool().query<DocumentRow>(
    `select ${columns} from crm.commercial_documents where workspace_id = $1 and proposal_id = $2 and id = $3`,
    [workspace, proposal, id],
  );
  return rows[0] ? toDocument(rows[0]) : null;
}

async function existingDocument(client: PoolClient, workspace: string, proposal: string, entry: string | null) {
  const { rows } = await client.query<DocumentRow>(
    `select ${columns} from crm.commercial_documents where workspace_id = $1 and proposal_id = $2
      and collection_entry_id is not distinct from $3 and change_request_id is null`, [workspace, proposal, entry],
  );
  return rows[0] ?? null;
}

/** Create an internal snapshot from an accepted proposal or a recorded collection entry. */
export async function issueCommercialDocument(user: AuthUser, input: Record<string, unknown>): Promise<DbApiResult> {
  const proposal = typeof input.proposalId === 'string' ? input.proposalId : '';
  const entry = typeof input.collectionEntryId === 'string' && input.collectionEntryId ? input.collectionEntryId : null;
  const change = typeof input.changeRequestId === 'string' && input.changeRequestId ? input.changeRequestId : null;
  if (!proposal || (entry && change)) return fail(400, 'invalid_document', 'A proposal and at most one source are required.');
  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const result = await client.query<{
      status: string; currency: string; client_name: string; reference: string | null; language: 'ar' | 'en';
      total_egp: string; discount_egp: string; quote: CommercialDocument['snapshot'] & { lines: CommercialDocument['snapshot']['lines'] };
      vat_rate_percent: string | null; vat_registration_number: string | null;
    }>(
      `select status, currency, client_name, reference, language, total_egp, discount_egp, quote,
              vat_rate_percent, vat_registration_number from crm.commercial_proposals
        where workspace_id = $1 and id = $2 for update`, [user.uid, proposal],
    );
    const row = result.rows[0];
    if (!row) { await client.query('rollback'); return fail(404, 'not_found', 'No such proposal.'); }
    const prior = change
      ? (await client.query<DocumentRow>(`select ${columns} from crm.commercial_documents
          where workspace_id = $1 and proposal_id = $2 and change_request_id = $3`, [user.uid, proposal, change])).rows[0]
      : await existingDocument(client, user.uid, proposal, entry);
    if (prior) { await client.query('rollback'); return { status: 200, body: { document: toDocument(prior) } }; }
    if (row.status !== 'accepted' || row.currency !== 'EGP') {
      await client.query('rollback'); return fail(409, 'not_accepted', 'An accepted EGP proposal is required.');
    }
    let kind: CommercialDocumentKind = 'invoice', invoiceId: string | null = null;
    let amount = Math.round(Number(row.total_egp) * 100), transactionReference: string | null = null;
    let lines = row.quote.lines;
    let discount = Math.round(Number(row.discount_egp) * 100);
    if (change) {
      if (!await existingDocument(client, user.uid, proposal, null)) {
        await client.query('rollback'); return fail(409, 'invoice_required', 'Issue the original invoice first.');
      }
      const approved = await client.query<{ amount: string; scope_text: string; base: string }>(
        `select c.amount_piasters as amount, c.scope_text, v.amount_piasters as base
           from crm.contract_change_requests c
           join crm.commercial_contracts k on k.workspace_id = c.workspace_id and k.id = c.contract_id
           join crm.commercial_contract_versions v on v.workspace_id = c.workspace_id
             and v.contract_id = c.contract_id and v.version = c.base_version
          where c.workspace_id = $1 and k.proposal_id = $2 and c.id = $3 and c.status = 'approved'`,
        [user.uid, proposal, change],
      );
      const source = approved.rows[0];
      if (!source) { await client.query('rollback'); return fail(404, 'change_not_found', 'No such approved change.'); }
      const billed = await client.query<{ total: string }>(
        `select coalesce(sum((snapshot->>'amountPiasters')::bigint), 0)::text as total
          from crm.commercial_documents where workspace_id = $1 and proposal_id = $2 and kind = 'invoice'`,
        [user.uid, proposal],
      );
      if (Number(billed.rows[0].total) !== Number(source.base)) {
        await client.query('rollback'); return fail(409, 'billing_base_mismatch', 'Reconcile earlier changes or credits before billing this version.');
      }
      amount = Number(source.amount) - Number(source.base);
      if (amount <= 0) { await client.query('rollback'); return fail(409, 'credit_required', 'A reduction requires a credit document.'); }
      lines = [{ id: change, label: source.scope_text, amount: amount / 100, kind: 'change' }];
      discount = 0;
    }
    if (entry) {
      const invoice = await existingDocument(client, user.uid, proposal, null);
      if (!invoice) { await client.query('rollback'); return fail(409, 'invoice_required', 'Issue the internal invoice first.'); }
      const payment = await client.query<{ kind: 'collection' | 'refund'; amount_piasters: string; reference: string; invoice_id: string | null }>(
        'select kind, amount_piasters, reference, invoice_id from crm.proposal_collection_entries where workspace_id = $1 and proposal_id = $2 and id = $3',
        [user.uid, proposal, entry],
      );
      if (!payment.rows[0]) { await client.query('rollback'); return fail(404, 'entry_not_found', 'No such collection entry.'); }
      kind = payment.rows[0].kind === 'collection' ? 'receipt' : 'refund_receipt';
      invoiceId = payment.rows[0].invoice_id ?? invoice.id;
      amount = Number(payment.rows[0].amount_piasters);
      transactionReference = payment.rows[0].reference;
    }
    const id = randomUUID();
    const number = `${kind === 'invoice' ? 'INV' : kind === 'receipt' ? 'REC' : 'REF'}-${id.toUpperCase()}`;
    const snapshot: CommercialDocument['snapshot'] = {
      clientName: row.client_name, proposalReference: row.reference, currency: row.currency, language: row.language,
      amountPiasters: amount, discountPiasters: discount,
      lines, vatRatePercent: row.vat_rate_percent === null ? null : Number(row.vat_rate_percent),
      vatRegistrationNumber: row.vat_registration_number, transactionReference,
    };
    const created = await client.query<DocumentRow>(
      `insert into crm.commercial_documents (workspace_id, id, proposal_id, kind, collection_entry_id, invoice_id, number, snapshot, change_request_id)
       values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9) returning ${columns}`,
      [user.uid, id, proposal, kind, entry, invoiceId, number, JSON.stringify(snapshot), change],
    );
    await client.query('commit');
    return { status: 200, body: { document: toDocument(created.rows[0]) } };
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally { client.release(); }
}
