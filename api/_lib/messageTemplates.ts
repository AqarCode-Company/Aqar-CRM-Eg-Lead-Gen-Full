/**
 * The template screen's data: the WhatsApp message templates Meta has to approve before anything may
 * be sent outside the 24-hour service window.
 *
 * Two operations, both of them reads of Meta or of what a previous read stored: list what we hold,
 * and refresh it from the WABA. Nothing here sends a message, creates a template at Meta, or spends
 * anything. A template that is not approved is shown as not approved, never as usable.
 */
import { randomUUID } from 'node:crypto';
import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { openSecret } from './secretBox.js';
import { graphBase } from './socialGraph.js';
import { asRecord, text } from './socialAccounts.js';
import { assertWritableWorkspace } from './workspaceGuard.js';

export type TemplateStatus = 'pending' | 'approved' | 'rejected' | 'paused';
export type TemplateCategory = 'utility' | 'marketing' | 'authentication';

export interface NormalizedTemplate {
  metaId: string | null;
  name: string;
  language: string;
  category: TemplateCategory;
  status: TemplateStatus;
  body: string;
  variables: string[];
  rejectedReason: string | null;
}

/** Meta's status words, collapsed to the four states the screen draws. Anything else is not usable. */
export function normalizeStatus(raw: unknown): TemplateStatus {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (value === 'approved') return 'approved';
  if (value === 'rejected') return 'rejected';
  if (value === 'paused' || value === 'disabled' || value === 'pending_deletion') return 'paused';
  // PENDING, IN_APPEAL and anything unrecognised: not approved, so not sendable.
  return 'pending';
}

export function normalizeCategory(raw: unknown): TemplateCategory {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (value === 'marketing') return 'marketing';
  if (value === 'authentication') return 'authentication';
  return 'utility';
}

/** The placeholders a body carries, in order of first appearance: {{1}} and {{name}} alike. */
export function templateVariables(body: string): string[] {
  const seen: string[] = [];
  for (const match of body.matchAll(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g)) {
    if (!seen.includes(match[1])) seen.push(match[1]);
  }
  return seen;
}

/**
 * Meta sends the body inside components, alongside header, footer and buttons. The screen shows the
 * body text and its placeholders; the rest is kept at Meta and not copied here.
 */
export function readTemplatePayload(payload: unknown): NormalizedTemplate[] {
  const data = asRecord(payload).data;
  if (!Array.isArray(data)) return [];
  const out: NormalizedTemplate[] = [];
  for (const entry of data) {
    const row = asRecord(entry);
    const name = text(row.name, 120);
    if (!name) continue;
    const components = Array.isArray(row.components) ? row.components : [];
    let body = '';
    for (const component of components) {
      const item = asRecord(component);
      if (text(item.type, 20).toUpperCase() !== 'BODY') continue;
      body = text(item.text, 4000);
      break;
    }
    out.push({
      metaId: text(row.id, 80) || null,
      name,
      language: text(row.language, 20) || 'ar',
      category: normalizeCategory(row.category),
      status: normalizeStatus(row.status),
      body,
      variables: templateVariables(body),
      rejectedReason: text(row.rejected_reason, 400) || null,
    });
  }
  return out;
}

interface TemplateDbRow {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  body: string | null;
  variables: unknown;
  rejected_reason: string | null;
  updated_at: string;
  account_name: string | null;
}

/** What the screen lists: every template we hold, and whether a WABA is configured to read more. */
export async function listTemplates(user: AuthUser): Promise<DbApiResult> {
  const pool = getDbPool();
  const accounts = await pool.query<{ id: string; display_name: string | null; waba: string | null }>(
    `select id, display_name, nullif(settings->>'waba_id', '') as waba
       from crm.channel_accounts
      where workspace_id = $1 and channel = 'whatsapp'
      order by created_at`,
    [user.uid],
  );
  const rows = await pool.query<TemplateDbRow>(
    `select t.id, t.name, t.language, t.category, t.status, t.body, t.variables, t.rejected_reason,
            t.updated_at, a.display_name as account_name
       from crm.whatsapp_templates t
       join crm.channel_accounts a on a.id = t.channel_account_id and a.workspace_id = t.workspace_id
      where t.workspace_id = $1
      order by case t.status when 'approved' then 0 when 'pending' then 1 when 'rejected' then 2 else 3 end,
               t.name`,
    [user.uid],
  );
  return {
    status: 200,
    body: {
      templates: rows.rows.map((row) => ({
        id: row.id,
        name: row.name,
        language: row.language,
        category: row.category,
        status: row.status,
        body: row.body,
        variables: Array.isArray(row.variables) ? row.variables : [],
        rejectedReason: row.rejected_reason,
        updatedAt: row.updated_at,
        accountName: row.account_name,
      })),
      // The screen has to be able to say why the list is empty: no number, no WABA, or nothing sent
      // to Meta yet are three different answers.
      accounts: accounts.rows.map((row) => ({ id: row.id, displayName: row.display_name, waba: row.waba })),
      windowHours: 24,
    },
  };
}

/**
 * Refresh the list from Meta. Fails closed with a code rather than an empty list: a screen that
 * silently shows nothing because a token is missing would read as "no templates exist".
 */
export async function syncTemplates(user: AuthUser): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const pool = getDbPool();
  const account = await pool.query<{
    id: string;
    display_name: string | null;
    waba: string | null;
    credentials_ciphertext: string | null;
  }>(
    `select id, display_name, nullif(settings->>'waba_id', '') as waba, credentials_ciphertext
       from crm.channel_accounts
      where workspace_id = $1 and channel = 'whatsapp'
      order by created_at
      limit 1`,
    [user.uid],
  );
  if (!account.rowCount) return { status: 409, body: { error: 'no_channel_account' } };
  const row = account.rows[0];
  if (!row.waba) return { status: 409, body: { error: 'no_waba' } };
  if (!row.credentials_ciphertext) return { status: 409, body: { error: 'no_token' } };

  let token = '';
  try {
    token = openSecret(row.credentials_ciphertext);
  } catch {
    return { status: 409, body: { error: 'no_encryption_key' } };
  }
  if (!token) return { status: 409, body: { error: 'no_token' } };

  const url = `${graphBase()}/${encodeURIComponent(row.waba)}/message_templates?fields=id,name,language,category,status,components,rejected_reason&limit=100`;
  let payload: unknown = null;
  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(20_000),
    });
    payload = await response.json().catch(() => null);
    if (!response.ok) {
      const message = text(asRecord(asRecord(payload).error).message, 300);
      return { status: 502, body: { error: 'graph_error', detail: message || `HTTP ${response.status}` } };
    }
  } catch (err) {
    return { status: 502, body: { error: 'graph_error', detail: err instanceof Error ? err.message : 'network' } };
  }

  const templates = readTemplatePayload(payload);
  let stored = 0;
  for (const template of templates) {
    const saved = await pool.query(
      `insert into crm.whatsapp_templates as current_template
         (id, workspace_id, channel_account_id, name, language, category, status, body, variables,
          meta_id, rejected_reason, synced_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, now())
       on conflict (channel_account_id, name, language) do update
          set category = excluded.category,
              status = excluded.status,
              body = excluded.body,
              variables = excluded.variables,
              meta_id = excluded.meta_id,
              rejected_reason = excluded.rejected_reason,
              synced_at = now(),
              updated_at = now()
        where current_template.workspace_id = excluded.workspace_id
       returning id`,
      [
        randomUUID(),
        user.uid,
        row.id,
        template.name,
        template.language,
        template.category,
        template.status,
        template.body,
        JSON.stringify(template.variables),
        template.metaId,
        template.rejectedReason,
      ],
    );
    if (saved.rowCount) stored += 1;
  }
  return {
    status: 200,
    body: {
      stored,
      approved: templates.filter((t) => t.status === 'approved').length,
      pending: templates.filter((t) => t.status === 'pending').length,
      rejected: templates.filter((t) => t.status === 'rejected').length,
    },
  };
}
