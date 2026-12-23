import { callApi } from '@aqar/api-client';

/**
 * Delivery runs, read through the named-action client.
 *
 * The workflow engine behind these actions is implemented and owned by the API
 * (`api/_lib/workflows.ts`, `db/migrations/0036_workflow_foundation.sql`). No screen read it before
 * this one, so this is the first UI over it rather than a moved legacy screen. Reads only: nothing
 * here starts, moves or completes a run.
 */
export interface WorkflowTemplateVersion {
  id: string;
  versionNo: number;
  status: 'draft' | 'published' | 'retired';
  publishedAt: string | null;
}

export interface WorkflowTemplate {
  id: string;
  templateKey: string;
  name: string;
  description: string;
  versions: WorkflowTemplateVersion[];
}

export interface WorkflowStageRun {
  runNo: number;
  status: string;
  stageName: string;
  enteredAt: string | null;
  exitedAt: string | null;
  dueAt: string | null;
}

export interface WorkflowInstance {
  id: string;
  title: string;
  status: string;
  currentStageName: string;
  startedAt: string | null;
  completedAt: string | null;
  pausedAt: string | null;
  runs: WorkflowStageRun[];
  approvals: Array<{ id: string; requestNo: number; status: string; requestedAt: string | null; decidedAt: string | null }>;
}

export class DeliveryNotFoundError extends Error {
  constructor(instanceId: string) {
    super(`No delivery run with id ${instanceId} in this workspace.`);
    this.name = 'DeliveryNotFoundError';
  }
}

/** The playbooks a delivery can be started from: templates with at least one published version. */
export async function fetchDeliveryPlaybooks(): Promise<WorkflowTemplate[]> {
  const result = await callApi<{ templates?: unknown }>('workflow-template-list', {});
  if (!Array.isArray(result.templates)) return [];
  return result.templates
    .map((row) => {
      const record = (row ?? {}) as Record<string, unknown>;
      const versions = Array.isArray(record.versions) ? record.versions : [];
      return {
        id: String(record.id ?? ''),
        templateKey: String(record.templateKey ?? ''),
        name: String(record.name ?? ''),
        description: typeof record.description === 'string' ? record.description : '',
        versions: versions.map((version) => {
          const item = (version ?? {}) as Record<string, unknown>;
          return {
            id: String(item.id ?? ''),
            versionNo: Number(item.versionNo ?? 0),
            status: item.status === 'published' || item.status === 'retired' ? item.status : 'draft',
            publishedAt: typeof item.publishedAt === 'string' ? item.publishedAt : null,
          } as WorkflowTemplateVersion;
        }),
      } as WorkflowTemplate;
    })
    .filter((template) => template.versions.some((version) => version.status === 'published'));
}

/** One delivery run, by id. A missing id is a 404 from the API and is reported as such. */
export async function fetchDeliveryRun(instanceId: string): Promise<WorkflowInstance> {
  const trimmed = instanceId.trim();
  if (!trimmed) throw new DeliveryNotFoundError(instanceId);
  let result: { instance?: unknown };
  try {
    result = await callApi<{ instance?: unknown }>('workflow-instance-get', { instanceId: trimmed });
  } catch (error) {
    const status = (error as { status?: unknown } | null)?.status;
    const message = error instanceof Error ? error.message : '';
    if (status === 404 || /not_found|not found/i.test(message)) throw new DeliveryNotFoundError(trimmed);
    throw error;
  }
  const record = (result.instance ?? {}) as Record<string, unknown>;
  if (!record.id) throw new DeliveryNotFoundError(trimmed);
  return {
    id: String(record.id),
    title: String(record.title ?? ''),
    status: String(record.status ?? ''),
    currentStageName: String(record.currentStageName ?? ''),
    startedAt: typeof record.startedAt === 'string' ? record.startedAt : null,
    completedAt: typeof record.completedAt === 'string' ? record.completedAt : null,
    pausedAt: typeof record.pausedAt === 'string' ? record.pausedAt : null,
    runs: Array.isArray(record.runs)
      ? record.runs.map((run) => {
          const item = (run ?? {}) as Record<string, unknown>;
          return {
            runNo: Number(item.runNo ?? 0),
            status: String(item.status ?? ''),
            stageName: String(item.stageName ?? ''),
            enteredAt: typeof item.enteredAt === 'string' ? item.enteredAt : null,
            exitedAt: typeof item.exitedAt === 'string' ? item.exitedAt : null,
            dueAt: typeof item.dueAt === 'string' ? item.dueAt : null,
          };
        })
      : [],
    approvals: Array.isArray(record.approvals)
      ? record.approvals.map((approval) => {
          const item = (approval ?? {}) as Record<string, unknown>;
          return {
            id: String(item.id ?? ''),
            requestNo: Number(item.requestNo ?? 0),
            status: String(item.status ?? ''),
            requestedAt: typeof item.requestedAt === 'string' ? item.requestedAt : null,
            decidedAt: typeof item.decidedAt === 'string' ? item.decidedAt : null,
          };
        })
      : [],
  };
}
