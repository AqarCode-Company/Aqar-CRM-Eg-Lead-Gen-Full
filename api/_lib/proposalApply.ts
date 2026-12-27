/**
 * Applying an approved proposal.
 *
 * The assistant may only propose. The owner decides, and the press that applies runs the same
 * operations a human edit runs (built by buildCompanyUpdatePlan in the browser) through the same
 * executor the write action uses, in one transaction with the proposal's own state and the
 * sources of the values it writes.
 *
 * The browser builds the operations, so this module does not trust them: every operation is
 * checked against the proposal's own stored payload before anything is written. A field may only
 * carry the value the owner approved, and no field outside the proposal may be written except the
 * derived keys the edit path always recomputes (normalised name and phone, region label, search
 * tokens and text, updatedAt).
 */
import { randomUUID } from 'node:crypto';
import { executeWriteOps, getDbPool, type DbApiResult, type WriteOp } from './db.js';
import type { AuthUser } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

/** Keys the edit path derives from the record itself; they are never part of a proposal. */
const DERIVED_KEYS = new Set([
  'normalizedName',
  'phoneE164',
  'regionLabel',
  'governorateId',
  'cityId',
  'areaId',
  'searchTokens',
  'searchText',
  'updatedAt',
]);

/** Proposal field name -> company column. Only fields a company row actually has. */
const FIELD_COLUMNS: Record<string, string> = {
  nameAr: 'nameAr',
  phone: 'phone',
  website: 'website',
  notes: 'notes',
  email: 'email',
};

/** Every refusal carries a code the browser turns into the owner's own language. */
export type ApplyErrorCode =
  | 'no_company'
  | 'no_field'
  | 'no_value'
  | 'not_applicable'
  | 'empty_change'
  | 'too_many_ops'
  | 'unexpected_ops'
  | 'one_company_only'
  | 'one_audit_only'
  | 'wrong_company'
  | 'value_mismatch'
  | 'field_not_approved'
  | 'missing_field'
  | 'audit_mismatch'
  | 'no_proposal_id'
  | 'proposal_missing'
  | 'not_approved'
  | 'apply_failed';

export interface ApplyError {
  code: ApplyErrorCode;
  /** English, for the logs and the stored result. The card shows the code's own sentence. */
  error: string;
  field?: string;
}

export interface ApplyField {
  field: string;
  value: string;
  sourceUrl: string | null;
  quote: string | null;
  observedAt: string | null;
}

interface FieldPlan {
  companyId: string;
  fields: ApplyField[];
  /** Fields the proposal found that the company record has no column for. */
  skipped: string[];
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** The fields a proposal is asking to change, read from its own stored payload. */
export function proposalFields(
  tool: string,
  payload: Record<string, unknown>,
): FieldPlan | ApplyError {
  const companyId = text(payload.companyId);
  if (!companyId) return { code: 'no_company', error: 'The proposal does not name a company.' };
  if (tool === 'enrich_company') {
    const raw = asRecord(payload.fields);
    const names = Object.keys(raw);
    if (!names.length) return { code: 'no_field', error: 'The proposal found no field to apply.' };
    const supported = names.filter((name) => name in FIELD_COLUMNS);
    const skipped = names.filter((name) => !(name in FIELD_COLUMNS));
    if (!supported.length) {
      return { code: 'no_field', error: `The company record has no field for ${names.join(', ')}.` };
    }
    const fields: ApplyField[] = [];
    for (const name of supported) {
      const entry = asRecord(raw[name]);
      const value = text(entry.value);
      if (!value) return { code: 'no_value', error: `The proposal has no value for ${name}.`, field: name };
      fields.push({
        field: name,
        value,
        sourceUrl: text(entry.sourceUrl) || null,
        quote: text(entry.quote) || null,
        observedAt: text(entry.observedAt) || null,
      });
    }
    return { companyId, fields, skipped };
  }
  if (tool === 'update_company') {
    const names = Object.keys(payload).filter((name) => name !== 'companyId' && name in FIELD_COLUMNS);
    const skipped = Object.keys(payload).filter(
      (name) => name !== 'companyId' && !(name in FIELD_COLUMNS),
    );
    if (!names.length) {
      return { code: 'no_field', error: 'The proposal changes no field this record can hold.' };
    }
    const fields: ApplyField[] = [];
    for (const name of names) {
      const value = text(payload[name]);
      if (!value) return { code: 'no_value', error: `The proposal has no value for ${name}.`, field: name };
      fields.push({ field: name, value, sourceUrl: null, quote: null, observedAt: null });
    }
    return { companyId, fields, skipped };
  }
  return { code: 'not_applicable', error: `A ${tool} proposal is not applied to a company record.` };
}

/** Compare the value being written with the value the owner approved. */
function sameValue(field: string, approved: string, written: string): boolean {
  if (field === 'email') return approved.trim().toLowerCase() === written.trim().toLowerCase();
  if (field === 'phone') {
    const digits = (value: string) => value.replace(/\D+/g, '');
    const left = digits(approved);
    const right = digits(written);
    return left.length > 0 && left === right;
  }
  return approved.trim() === written.trim();
}

export type ApplyCheck =
  | { ok: true; companyId: string; fields: ApplyField[]; skipped: string[] }
  | ({ ok: false } & ApplyError);

/**
 * The envelope: what may be written, and only with the values the owner approved.
 * Derived keys are exempt because the edit path recomputes them from the record itself.
 */
export function validateApplyOps(
  tool: string,
  payload: Record<string, unknown>,
  ops: WriteOp[],
): ApplyCheck {
  const plan = proposalFields(tool, payload);
  if ('error' in plan) return { ok: false, ...plan };

  const list = Array.isArray(ops) ? ops : [];
  if (!list.length) return { ok: false, code: 'empty_change', error: 'The change to apply is empty.' };
  if (list.length > 10) {
    return { ok: false, code: 'too_many_ops', error: 'A proposal applies one record at a time.' };
  }

  const companies = list.filter((op) => op.op === 'update' && op.collection === 'companies');
  const audits = list.filter((op) => op.op === 'set' && op.collection === 'auditLogs');
  const rest = list.filter((op) => !companies.includes(op) && !audits.includes(op));
  if (rest.length) {
    return { ok: false, code: 'unexpected_ops', error: 'A proposal may only change its company and write its audit row.' };
  }
  if (companies.length !== 1) {
    return { ok: false, code: 'one_company_only', error: 'A proposal applies to exactly one company.' };
  }
  if (audits.length > 1) {
    return { ok: false, code: 'one_audit_only', error: 'One audit row per application.' };
  }

  const update = companies[0];
  if (String(update.id ?? '') !== plan.companyId) {
    return { ok: false, code: 'wrong_company', error: 'The change does not target the company the owner approved.' };
  }

  const data = asRecord(update.data);
  const approved = new Map(plan.fields.map((field) => [field.field, field.value]));
  for (const [key, raw] of Object.entries(data)) {
    if (approved.has(key)) {
      const written = raw === null || raw === undefined ? '' : String(raw);
      if (!sameValue(key, approved.get(key) as string, written)) {
        return {
          ok: false,
          code: 'value_mismatch',
          field: key,
          error: `The change writes a different ${key} than the owner approved.`,
        };
      }
      continue;
    }
    if (DERIVED_KEYS.has(key)) continue;
    return { ok: false, code: 'field_not_approved', field: key, error: `${key} was not part of the approved change.` };
  }
  for (const field of plan.fields) {
    if (!(field.field in data)) {
      return {
        ok: false,
        code: 'missing_field',
        field: field.field,
        error: `The approved change to ${field.field} is missing from the write.`,
      };
    }
  }

  if (audits.length) {
    const audit = asRecord(audits[0].data);
    if (text(audit.entity) !== 'company' || text(audit.entityId) !== plan.companyId) {
      return { ok: false, code: 'audit_mismatch', error: 'The audit row must describe the company being changed.' };
    }
  }

  return { ok: true, companyId: plan.companyId, fields: plan.fields, skipped: plan.skipped };
}

/** Keep the error on the proposal: it stays approved and unapplied, and the card shows why. */
async function storeApplyError(
  workspaceId: string,
  id: string,
  error: { code: string; error: string; field?: string },
): Promise<void> {
  await getDbPool()
    .query(
      `update crm.assistant_proposals
          set result = coalesce(result, '{}'::jsonb)
                       || jsonb_build_object('error', $3::text, 'errorCode', $4::text)
        where id = $1 and workspace_id = $2 and status = 'approved'`,
      [id, workspaceId, error.error, error.code],
    )
    .catch(() => undefined);
}

export async function applyProposal(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const input = asRecord(body);
  const id = text(input.id);
  const ops = (Array.isArray(input.ops) ? input.ops : []) as WriteOp[];
  if (!id) {
    return { status: 400, body: { code: 'no_proposal_id', error: 'A proposal id is required.' } };
  }
  if (!ops.length) {
    return { status: 400, body: { code: 'empty_change', error: 'The change to apply is empty.' } };
  }

  const client = await getDbPool().connect();
  try {
    await client.query('begin');
    const row = (
      await client.query(
        `select id, tool, payload, status, result
           from crm.assistant_proposals
          where id = $1 and workspace_id = $2
          for update`,
        [id, user.uid],
      )
    ).rows[0];
    if (!row) {
      await client.query('rollback');
      return { status: 404, body: { code: 'proposal_missing', error: 'No proposal with that id.' } };
    }
    if (row.status === 'applied') {
      await client.query('commit');
      return { status: 200, body: { id, status: 'applied', result: row.result, alreadyApplied: true } };
    }
    if (row.status !== 'approved') {
      await client.query('rollback');
      return {
        status: 409,
        body: {
          code: 'not_approved',
          error: `This proposal is ${row.status}; only an approved proposal is applied.`,
          status: row.status,
        },
      };
    }

    const check = validateApplyOps(row.tool, asRecord(row.payload), ops);
    if (!check.ok) {
      await client.query('rollback');
      await storeApplyError(user.uid, id, { code: check.code, error: check.error, field: check.field });
      return {
        status: 400,
        body: { code: check.code, error: check.error, field: check.field, status: 'approved' },
      };
    }

    // The target company must belong to this workspace. Without this check executeWriteOps writes
    // nothing for a foreign id, yet the proposal would be marked applied and its provenance row
    // would point at the foreign company.
    // Existence only: locking the company here would invert the order every generic write uses
    // (workspace row first, company second) and let a concurrent write deadlock with this one.
    // executeWriteOps takes the company lock after the workspace lock.
    const target = await client.query(
      'select id from crm.companies where id = $1 and workspace_id = $2',
      [check.companyId, user.uid],
    );
    if (!target.rowCount) {
      await client.query('rollback');
      const error = { code: 'company_missing', error: 'The company this change targets is not in this workspace.' };
      await storeApplyError(user.uid, id, error);
      return { status: 404, body: { ...error, status: 'approved' } };
    }

    await executeWriteOps(client, user, ops);

    const sourced = check.fields.filter((field) => field.sourceUrl && field.quote);
    for (const field of sourced) {
      await client.query(
        `insert into crm.company_field_sources
           (id, workspace_id, company_id, field, value, source_url, quote, observed_at, proposal_id)
         values ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz, $9)`,
        [
          randomUUID(),
          user.uid,
          check.companyId,
          field.field,
          field.value,
          field.sourceUrl,
          field.quote,
          field.observedAt && !Number.isNaN(Date.parse(field.observedAt)) ? field.observedAt : null,
          id,
        ],
      );
    }

    const result = {
      companyId: check.companyId,
      fields: check.fields.map((field) => ({ field: field.field, value: field.value })),
      fieldSources: sourced.length,
      // Fields the site yielded that the record has no column for are reported, not written.
      skipped: check.skipped,
    };
    await client.query(
      `update crm.assistant_proposals
          set status = 'applied', applied_at = now(), result = $3::jsonb
        where id = $1 and workspace_id = $2 and status = 'approved'`,
      [id, user.uid, JSON.stringify(result)],
    );
    await client.query('commit');
    return { status: 200, body: { id, status: 'applied', result } };
  } catch (err) {
    await client.query('rollback').catch(() => undefined);
    const message = err instanceof Error ? err.message : 'The change could not be applied.';
    await storeApplyError(user.uid, id, { code: 'apply_failed', error: message });
    return { status: 500, body: { code: 'apply_failed', error: message, status: 'approved' } };
  } finally {
    client.release();
  }
}
