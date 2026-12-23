import { callApi } from '@aqar/api-client';

/**
 * The Solution Studio domain, read and written through the named-action client.
 *
 * The actions are the ones added for this app (api/_lib/solutions.ts, migration 0040): the brief
 * with its scope and feasibility, the requirements under it and the risks against it. Every call is
 * scoped to the authenticated workspace by the API; nothing here sends a workspace id.
 */
export interface SolutionBrief {
  id: string;
  title: string;
  problem: string;
  proposedSolution: string;
  scopeIncluded: string;
  scopeExcluded: string;
  feasibilityVerdict: string;
  feasibilityNotes: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  requirementCount?: number;
  riskCount?: number;
}

export interface SolutionRequirement {
  id: string;
  kind: string;
  statement: string;
  priority: string;
  createdAt: string;
}

export interface SolutionRisk {
  id: string;
  description: string;
  severity: string;
  mitigation: string;
  createdAt: string;
}

export interface BriefDetail {
  brief: SolutionBrief;
  requirements: SolutionRequirement[];
  risks: SolutionRisk[];
}

export async function fetchBriefs(): Promise<SolutionBrief[]> {
  const result = await callApi<{ briefs?: unknown }>('solution-briefs-page', {});
  return Array.isArray(result.briefs) ? (result.briefs as SolutionBrief[]) : [];
}

export async function fetchBrief(id: string): Promise<BriefDetail> {
  const result = await callApi<{ brief?: SolutionBrief; requirements?: unknown; risks?: unknown }>(
    'solution-brief-get',
    { id },
  );
  if (!result.brief) throw new Error('The brief was not returned.');
  return {
    brief: result.brief,
    requirements: Array.isArray(result.requirements) ? (result.requirements as SolutionRequirement[]) : [],
    risks: Array.isArray(result.risks) ? (result.risks as SolutionRisk[]) : [],
  };
}

export async function saveBrief(input: {
  id?: string;
  title: string;
  problem: string;
  proposedSolution?: string;
  scopeIncluded?: string;
  scopeExcluded?: string;
  feasibilityVerdict?: string;
  feasibilityNotes?: string;
  status?: string;
}): Promise<SolutionBrief> {
  const result = await callApi<{ brief: SolutionBrief }>('solution-brief-save', input);
  return result.brief;
}

export async function addRequirement(input: {
  briefId: string;
  statement: string;
  kind: string;
  priority: string;
}): Promise<SolutionRequirement> {
  const result = await callApi<{ requirement: SolutionRequirement }>('solution-requirement-save', input);
  return result.requirement;
}

export async function addRisk(input: {
  briefId: string;
  description: string;
  severity: string;
  mitigation: string;
}): Promise<SolutionRisk> {
  const result = await callApi<{ risk: SolutionRisk }>('solution-risk-save', input);
  return result.risk;
}
