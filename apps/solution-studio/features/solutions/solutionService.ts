import { callApi } from '@aqar/api-client';

/**
 * The Solution Studio domain: a solution's brief, its requirements and its risks.
 *
 * The actions are the ones migration 0040 created (`api/_lib/solutions.ts`):
 * `solution-briefs-page`, `solution-brief-get`, `solution-brief-save`, `solution-requirement-save`
 * and `solution-risk-save`. The API derives the workspace from the verified session, so nothing
 * here sends a workspace id, and a caller cannot ask for another workspace's solution.
 *
 * The brief is created and updated through one save action, which takes the fields present in the
 * request and leaves the rest alone; a requirement and a risk are added, edited and removed through
 * their own four. Every update is partial for the same reason: two people editing different fields
 * of one row cannot overwrite each other.
 */
export interface SolutionSummary {
  id: string;
  title: string;
  problem: string;
  status: string;
  feasibilityVerdict: string;
  createdAt: string;
  updatedAt: string;
  requirementCount?: number;
  riskCount?: number;
}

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
  /** The market system this solution builds (BR-72), or null when it is not tied to one. */
  system: MarketSystemOption | null;
  createdAt: string;
  updatedAt: string;
  requirementCount?: number;
  riskCount?: number;
}

/** A market system a solution can build, by name in both languages. */
export interface MarketSystemOption {
  id: string;
  nameAr: string;
  nameEn: string;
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

export interface SolutionDetail {
  brief: SolutionBrief;
  requirements: SolutionRequirement[];
  risks: SolutionRisk[];
}

export async function fetchSolutions(): Promise<SolutionSummary[]> {
  const result = await callApi<{ briefs?: unknown }>('solution-briefs-page', {});
  return Array.isArray(result.briefs) ? (result.briefs as SolutionSummary[]) : [];
}

export async function fetchSolution(id: string): Promise<SolutionDetail> {
  const result = await callApi<{ brief?: SolutionBrief; requirements?: unknown; risks?: unknown }>(
    'solution-brief-get',
    { id },
  );
  if (!result.brief) throw new Error('The solution was not returned.');
  return {
    brief: result.brief,
    requirements: Array.isArray(result.requirements) ? (result.requirements as SolutionRequirement[]) : [],
    risks: Array.isArray(result.risks) ? (result.risks as SolutionRisk[]) : [],
  };
}

/**
 * Creates a solution when `id` is absent, and updates the fields it is given when it is present.
 *
 * A field left out of the request is left alone by the API, so a status move sends the status and
 * nothing else: it cannot overwrite a paragraph another save is writing at the same time.
 */
export async function saveSolution(input: {
  id?: string;
  title?: string;
  problem?: string;
  proposedSolution?: string;
  scopeIncluded?: string;
  scopeExcluded?: string;
  feasibilityVerdict?: string;
  feasibilityNotes?: string;
  status?: string;
  /** An empty string removes the link to a market system. */
  systemId?: string;
}): Promise<SolutionBrief> {
  const result = await callApi<{ brief: SolutionBrief }>('solution-brief-save', input);
  return result.brief;
}

/**
 * The market systems a brief can build, from the Market Research map (`market-systems-map`), across
 * every market: a solution is often drafted before the header is set to its market.
 */
export async function fetchMarketSystems(): Promise<MarketSystemOption[]> {
  const result = await callApi<{ systems?: unknown }>('market-systems-map', {});
  return Array.isArray(result.systems)
    ? (result.systems as MarketSystemOption[]).map(({ id, nameAr, nameEn }) => ({ id, nameAr, nameEn }))
    : [];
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

export async function updateRequirement(input: {
  id: string;
  statement: string;
  kind: string;
  priority: string;
}): Promise<SolutionRequirement> {
  const result = await callApi<{ requirement: SolutionRequirement }>('solution-requirement-update', input);
  return result.requirement;
}

export async function removeRequirement(id: string): Promise<string> {
  const result = await callApi<{ deleted: string }>('solution-requirement-delete', { id });
  return result.deleted;
}

export async function updateRisk(input: {
  id: string;
  description: string;
  severity: string;
  mitigation: string;
}): Promise<SolutionRisk> {
  const result = await callApi<{ risk: SolutionRisk }>('solution-risk-update', input);
  return result.risk;
}

export async function removeRisk(id: string): Promise<string> {
  const result = await callApi<{ deleted: string }>('solution-risk-delete', { id });
  return result.deleted;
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
