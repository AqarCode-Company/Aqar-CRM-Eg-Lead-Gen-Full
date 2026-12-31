import { callApi } from '@aqar/api-client';
import type { ProjectCostLedger } from '@aqar/contracts/project-profitability';
import type { DeliveryExpansion } from '@aqar/contracts';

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
  /** The CRM record the project belongs to, when it has been linked. */
  companyId?: string | null;
  /** Legacy display-name fallback; new UI should select one of the locale-specific names below. */
  companyName?: string | null;
  companyNameAr?: string | null;
  companyNameEn?: string | null;
  opportunityId?: string | null;
  opportunityName?: string | null;
}

/** What a handover is judged against, or what brings the client on board. */
export type ChecklistKind = 'qualification' | 'onboarding';

/** One line of a project's checklist. */
export interface ChecklistItem {
  id: string;
  label: string;
  state: string;
  note: string;
  position: number;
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

/** What a project delivers, read from the client's accepted proposal, else its newest issued one. */
export interface ProjectDelivers {
  proposal: { id: string; reference: string | null; status: string } | null;
  ambiguous?: boolean;
  selectedProposalId?: string | null;
  proposalOptions?: Array<{ id: string; reference: string | null; status: string }>;
  systems: { id: string; nameAr: string; nameEn: string; category: string }[];
}

export interface ProjectBlueprint {
  id: string;
  briefId: string;
  summary: string;
  status: string;
  steps: { id: string; name: string; detail: string; position: number; estimateDays: number | null }[];
}

export interface ProjectDetail {
  project: DeliveryProject;
  milestones: DeliveryMilestone[];
  deliverables: DeliveryDeliverable[];
  /** Missing from an older API, which read as nothing inherited. */
  delivers?: ProjectDelivers;
  costLedger?: ProjectCostLedger | null;
  expansions?: DeliveryExpansion[];
  blueprints?: ProjectBlueprint[];
}

/** The projects, of the clients in the market and the place chosen in the header when one is. */
export async function fetchProjects(scope: { market?: string; place?: string } = {}): Promise<DeliveryProject[]> {
  const result = await callApi<{ projects?: unknown }>('delivery-projects-page', {
    ...(scope.market ? { market: scope.market } : {}),
    ...(scope.place ? { place: scope.place } : {}),
  });
  return Array.isArray(result.projects) ? (result.projects as DeliveryProject[]) : [];
}

export async function fetchProject(id: string): Promise<ProjectDetail> {
  const result = await callApi<{ project?: DeliveryProject; milestones?: unknown; deliverables?: unknown; delivers?: ProjectDelivers; costLedger?: ProjectCostLedger | null; expansions?: DeliveryExpansion[]; blueprints?: ProjectBlueprint[] }>(
    'delivery-project-get',
    { id },
  );
  if (!result.project) throw new Error('The project was not returned.');
  return {
    project: result.project,
    milestones: Array.isArray(result.milestones) ? (result.milestones as DeliveryMilestone[]) : [],
    deliverables: Array.isArray(result.deliverables) ? (result.deliverables as DeliveryDeliverable[]) : [],
    delivers: result.delivers,
    costLedger: result.costLedger,
    expansions: result.expansions,
    blueprints: result.blueprints,
  };
}

export async function recordProjectCost(input: { projectId: string; reference: string; description: string; amount?: string; reversesId?: string; category?: import('@aqar/contracts/project-profitability').ProjectCostCategory }) {
  await callApi('delivery-project-save', { costEntry: input });
}

/** The project fields a form may change. An empty string clears a date or the SLA target. */
export interface ProjectPatch {
  status?: string;
  health?: string;
  dueAt?: string;
  slaTargetDays?: string;
  handoverNotes?: string;
}

/**
 * Create a project, or update the one `id` names with the fields given.
 *
 * With `opportunityId` the project is created from a won deal: the API takes the name, the client and
 * both links from it, and refuses a deal that is not won or already has a project.
 */
export async function saveProject(
  input: ProjectPatch & { id?: string; name?: string; clientName?: string; opportunityId?: string },
): Promise<DeliveryProject> {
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

export async function updateMilestone(input: { projectId: string; id: string; status: string }): Promise<void> {
  await callApi('delivery-milestone-save', input);
}

export async function updateDeliverable(input: { projectId: string; id: string; status: string }): Promise<void> {
  await callApi('delivery-deliverable-save', input);
}

export interface WonOpportunity {
  id: string;
  title: string;
  companyName: string;
}

/** The deals this workspace has won, newest first, read through the shared collection query. */
export async function fetchWonOpportunities(): Promise<WonOpportunity[]> {
  const result = await callApi<{ docs?: Array<{ id: string; data: Record<string, unknown> }> }>('query', {
    collection: 'opportunities',
    where: [
      { field: 'status', op: '==', value: 'won' },
      { field: 'isDeleted', op: '==', value: false },
    ],
    orderBy: [{ field: 'updatedAt', direction: 'desc' }],
    limit: 100,
  });
  return (result.docs ?? []).map((doc) => ({
    id: doc.id,
    title: typeof doc.data.title === 'string' ? doc.data.title : '',
    companyName: typeof doc.data.companyName === 'string' ? doc.data.companyName : '',
  }));
}

/**
 * Point the project at the company it is for and the opportunity that sold it.
 *
 * An absent field leaves a link alone; an empty string clears it. The API refuses a company or an
 * opportunity this workspace does not own, so a link can never join to nothing.
 */
export async function linkProject(input: {
  id: string;
  companyId?: string;
  opportunityId?: string;
  selectedProposalId?: string | null;
}): Promise<{ companyId: string | null; opportunityId: string | null }> {
  const result = await callApi<{ project: { companyId: string | null; opportunityId: string | null } }>(
    'delivery-project-link',
    input,
  );
  return result.project;
}

export async function fetchChecklist(projectId: string, kind: ChecklistKind): Promise<ChecklistItem[]> {
  const result = await callApi<{ items?: unknown }>('delivery-checklist-page', { projectId, kind });
  return Array.isArray(result.items) ? (result.items as ChecklistItem[]) : [];
}

/** Write the first onboarding steps of a project, all of them or none. */
export async function startOnboarding(projectId: string, steps: readonly string[]): Promise<void> {
  await callApi('delivery-onboarding-start', { projectId, steps });
}

export async function saveChecklistItem(input: {
  projectId: string;
  kind?: ChecklistKind;
  id?: string;
  label?: string;
  state?: string;
  note?: string;
}): Promise<ChecklistItem> {
  const result = await callApi<{ item: ChecklistItem }>('delivery-checklist-save', input);
  return result.item;
}
