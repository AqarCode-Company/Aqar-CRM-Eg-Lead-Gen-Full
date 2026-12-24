import { callApi } from '@aqar/api-client';

/**
 * The Delivery & Success domain, read and written through the named-action client.
 *
 * The actions are the ones added for this app (api/_lib/delivery.ts, migration 0040): the project
 * with its SLA and health, the milestones it must reach and the deliverables the client receives.
 * Every call is scoped to the authenticated workspace by the API; nothing here sends a workspace id.
 */
export interface DeliveryProject {
  id: string;
  name: string;
  clientName: string;
  handoverNotes: string;
  status: string;
  health: string;
  slaTargetDays: number | null;
  startedAt: string | null;
  dueAt: string | null;
  createdAt: string;
  updatedAt: string;
  milestoneCount?: number;
  deliverableCount?: number;
}

export interface DeliveryMilestone {
  id: string;
  name: string;
  position: number;
  status: string;
  dueAt: string | null;
  reachedAt: string | null;
}

export interface DeliveryDeliverable {
  id: string;
  name: string;
  kind: string;
  status: string;
  milestoneId: string | null;
  createdAt: string;
}

export interface ProjectDetail {
  project: DeliveryProject;
  milestones: DeliveryMilestone[];
  deliverables: DeliveryDeliverable[];
}

export async function fetchProjects(): Promise<DeliveryProject[]> {
  const result = await callApi<{ projects?: unknown }>('delivery-projects-page', {});
  return Array.isArray(result.projects) ? (result.projects as DeliveryProject[]) : [];
}

export async function fetchProject(id: string): Promise<ProjectDetail> {
  const result = await callApi<{ project?: DeliveryProject; milestones?: unknown; deliverables?: unknown }>(
    'delivery-project-get',
    { id },
  );
  if (!result.project) throw new Error('The project was not returned.');
  return {
    project: result.project,
    milestones: Array.isArray(result.milestones) ? (result.milestones as DeliveryMilestone[]) : [],
    deliverables: Array.isArray(result.deliverables) ? (result.deliverables as DeliveryDeliverable[]) : [],
  };
}

export async function saveProject(input: {
  id?: string;
  name: string;
  clientName?: string;
  handoverNotes?: string;
  status?: string;
  health?: string;
  slaTargetDays?: number | null;
}): Promise<DeliveryProject> {
  const result = await callApi<{ project: DeliveryProject }>('delivery-project-save', input);
  return result.project;
}

export async function addMilestone(input: { projectId: string; name: string; status?: string }): Promise<DeliveryMilestone> {
  const result = await callApi<{ milestone: DeliveryMilestone }>('delivery-milestone-save', input);
  return result.milestone;
}

export async function addDeliverable(input: {
  projectId: string;
  name: string;
  kind?: string;
  milestoneId?: string | null;
}): Promise<DeliveryDeliverable> {
  const result = await callApi<{ deliverable: DeliveryDeliverable }>('delivery-deliverable-save', input);
  return result.deliverable;
}
