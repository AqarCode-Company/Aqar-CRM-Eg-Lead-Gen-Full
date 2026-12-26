import { callApi } from '@aqar/api-client';

/**
 * The workflow screens' side of the workflow actions.
 *
 * The nine tables and the twelve actions have existed since migration 0036 and nothing in any app
 * could reach them: the sidebar's "workflows" gap was a screen that did not exist rather than a
 * service that did not. These are the four calls a reader needs - what templates exist, what a
 * template's published version is, how to start one, and where an instance has got to.
 */
export interface WorkflowTemplateVersion {
  id: string;
  versionNo: number;
  status: string;
  createdAt: string;
  publishedAt: string | null;
}

export interface WorkflowTemplate {
  id: string;
  templateKey: string;
  name: string;
  description: string | null;
  createdAt: string;
  versions: WorkflowTemplateVersion[];
}

export interface WorkflowStageRun {
  id: string;
  stageKey: string;
  stageName: string;
  status: string;
  inputData?: Record<string, unknown>;
  enteredAt: string | null;
  exitedAt: string | null;
}

/** One input the template defined for a stage, in the shape the server validates it. */
export interface WorkflowInputField {
  type: 'string' | 'number' | 'boolean';
  required?: boolean;
  maxLength?: number;
  enum?: Array<string | number | boolean>;
}

export interface WorkflowInstance {
  id: string;
  title: string;
  status: string;
  templateVersionId: string;
  startedAt: string | null;
  completedAt: string | null;
  runs?: WorkflowStageRun[];
  version: number;
  currentStageName: string;
  approvalRequired: boolean;
  isTerminal: boolean;
  inputSchema: Record<string, WorkflowInputField>;
  transitions?: Array<{ key: string; targetName: string; requiredInputs: string[] }>;
  approvals?: Array<{ id: string; status: string; stageRunId: string }>;
  assignments?: Array<{ assigneeUid: string; status: string }>;
  currentStage?: WorkflowStageRun | null;
}

export async function listWorkflowTemplates(): Promise<WorkflowTemplate[]> {
  const result = await callApi<{ templates?: unknown }>('workflow-template-list', {});
  return Array.isArray(result.templates) ? (result.templates as WorkflowTemplate[]) : [];
}

/** Seed the validation template the API ships, for a workspace that has none yet. */
export async function seedValidationTemplate(): Promise<void> {
  await callApi('workflow-validation-template', {});
}

export async function startWorkflow(input: {
  templateVersionId: string;
  title: string;
  idempotencyKey: string;
}): Promise<WorkflowInstance> {
  const result = await callApi<{ instance: WorkflowInstance }>('workflow-start', input);
  return result.instance;
}

export async function getWorkflowInstance(instanceId: string): Promise<WorkflowInstance> {
  const result = await callApi<{ instance: WorkflowInstance }>('workflow-instance-get', { instanceId });
  return result.instance;
}

/** A key that makes a double click start one workflow rather than two. */
export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
