import { getDbPool, type AuthUser, type DbApiResult } from './db.js';
import { assertWritableWorkspace } from './workspaceGuard.js';
import type { DeliveryExpansion } from '../../packages/contracts/src/delivery-expansion.js';

export async function deliveryExpansions(workspace: string, projectId: string): Promise<DeliveryExpansion[]> {
  const { rows } = await getDbPool().query<DeliveryExpansion>(
    `select id, title, status from crm.opportunities
      where workspace_id = $1 and source_delivery_project_id = $2 and not is_deleted
      order by created_at desc, id`, [workspace, projectId]);
  return rows;
}

/** Link an existing CRM opportunity to the delivered project that originated it. */
export async function deliveryExpansionLink(user: AuthUser, body: unknown): Promise<DbApiResult> {
  const readOnly = await assertWritableWorkspace(user.uid);
  if (readOnly) return readOnly;
  const payload = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  const projectId = typeof payload.projectId === 'string' ? payload.projectId.trim() : '';
  const opportunityId = typeof payload.opportunityId === 'string' ? payload.opportunityId.trim() : '';
  if (!projectId || !opportunityId) return { status: 400, body: { error: 'Project and opportunity are required.' } };
  const pool = getDbPool();
  const remove = payload.remove === true;
  const result = remove
    ? await pool.query(`update crm.opportunities set source_delivery_project_id = null, updated_at = now()
        where workspace_id = $1 and id = $3 and source_delivery_project_id = $2 and not is_deleted returning id`,
      [user.uid, projectId, opportunityId])
    : await pool.query(`update crm.opportunities o set source_delivery_project_id = p.id, updated_at = now()
        from crm.delivery_projects p
        where p.workspace_id = $1 and p.id = $2 and o.workspace_id = p.workspace_id and o.id = $3
          and p.status in ('delivered', 'closed') and p.company_id is not null and o.company_id = p.company_id
          and p.opportunity_id is distinct from o.id and not o.is_deleted
          and (o.source_delivery_project_id is null or o.source_delivery_project_id = p.id)
        returning o.id`, [user.uid, projectId, opportunityId]);
  if (!result.rowCount) return { status: 409, body: { error: 'The opportunity cannot be linked to this delivered project.' } };
  return { status: 200, body: { expansions: await deliveryExpansions(user.uid, projectId) } };
}
