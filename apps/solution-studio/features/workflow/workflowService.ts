import { callApi } from '@aqar/api-client';

/**
 * The workspace's workflow definitions, read through the named-action client.
 *
 * The engine behind these actions is implemented and owned by the API (`api/_lib/workflows.ts`,
 * `db/migrations/0036_workflow_foundation.sql`); no screen in the product read it before this one,
 * so this is the first UI over it rather than a moved legacy screen. Reads only: nothing here
 * creates, publishes or starts a workflow.
 */
export interface WorkflowTemplateVersion {
  id: string;
  versionNo: number;
  status: 'draft' | 'published' | 'retired';
  createdAt: string;
  publishedAt: string | null;
}

export interface WorkflowTemplate {
  id: string;
  templateKey: string;
  name: string;
  description: string;
  createdAt: string;
  versions: WorkflowTemplateVersion[];
}

export async function fetchWorkflowTemplates(): Promise<WorkflowTemplate[]> {
  const result = await callApi<{ templates?: unknown }>('workflow-template-list', {});
  if (!Array.isArray(result.templates)) return [];
  return result.templates.map(normalizeTemplate);
}

/** The response is JSON from SQL; a malformed row is dropped rather than rendered as undefined. */
function normalizeTemplate(row: unknown): WorkflowTemplate {
  const record = (row ?? {}) as Record<string, unknown>;
  return {
    id: String(record.id ?? ''),
    templateKey: String(record.templateKey ?? ''),
    name: String(record.name ?? ''),
    description: typeof record.description === 'string' ? record.description : '',
    createdAt: String(record.createdAt ?? ''),
    versions: Array.isArray(record.versions)
      ? record.versions.map((version) => {
          const item = (version ?? {}) as Record<string, unknown>;
          return {
            id: String(item.id ?? ''),
            versionNo: Number(item.versionNo ?? 0),
            status: item.status === 'published' || item.status === 'retired' ? item.status : 'draft',
            createdAt: String(item.createdAt ?? ''),
            publishedAt: typeof item.publishedAt === 'string' ? item.publishedAt : null,
          };
        })
      : [],
  };
}
