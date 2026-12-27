import { callApi } from '@aqar/api-client';

/**
 * The research project's data layer: the ten `research-*` actions of `api/_lib/research.ts`.
 *
 * The API derives the workspace from the verified session, so nothing here sends one. The rules live
 * there too - what a verified finding needs, when a project is closed - and a refusal arrives as a
 * code that `researchCopy.ts` says in the reader's language.
 */
export type ResearchStatus = 'draft' | 'active' | 'concluded' | 'archived';
export type ItemKind = 'objective' | 'question' | 'hypothesis' | 'conclusion';
export type Certainty = 'verified' | 'estimate' | 'assumption';
export type Outcome = 'supported' | 'refuted' | 'inconclusive';
export type Transition = 'start' | 'conclude' | 'reopen' | 'archive' | 'restore';

export interface ResearchProject {
  id: string;
  title: string;
  summary: string;
  scope: 'internal' | 'client';
  status: ResearchStatus;
  companyId: string | null;
  companyName: string | null;
  ideaId: string | null;
  ideaTitle: string | null;
  /** The market and the place studied, in the shape the header carries them. */
  market: string | null;
  marketAr: string | null;
  marketEn: string | null;
  place: string | null;
  direction: string | null;
  placeAr: string | null;
  placeEn: string | null;
  startsOn: string | null;
  dueOn: string | null;
  concludedAt: string | null;
  createdAt: string;
  updatedAt: string;
  questionCount: number;
  openQuestionCount: number;
  findingCount: number;
}

export interface ResearchItem {
  id: string;
  kind: ItemKind;
  body: string;
  state: string;
  note: string;
}

export interface FindingSource {
  id: string;
  title: string;
  url: string;
  publisher: string | null;
}

export interface ResearchFinding {
  id: string;
  questionId: string | null;
  body: string;
  certainty: Certainty;
  createdAt: string;
  sources: FindingSource[];
}

export interface ResearchValidation {
  id: string;
  hypothesisId: string;
  findingId: string | null;
  outcome: Outcome;
  note: string;
  createdBy: string;
  createdAt: string;
}

export interface ResearchRecord {
  project: ResearchProject;
  items: ResearchItem[];
  findings: ResearchFinding[];
  validations: ResearchValidation[];
}

export interface ProjectInput {
  id?: string;
  title: string;
  summary: string;
  scope: 'internal' | 'client';
  companyId: string | null;
  ideaId: string | null;
  startsOn: string | null;
  dueOn: string | null;
  market: string;
  place: string;
  /** The questions a new project opens with. */
  questions?: string[];
}

/** What the workspace holds about one market and place, counted when it is asked for. */
export interface ResearchBrief {
  clients: { total: number; needSite: number; siteUnknown: number; noPhone: number; contacted: number };
  competitors: { total: number; noPrice: number; stalePrice: number; changedPrice: number; lastPriceAt: string | null };
  sources: { total: number; stale: number; changed: number };
}

export function getBrief(scope: { market: string; place: string }): Promise<ResearchBrief> {
  return callApi('research-brief', scope);
}

export type WebResultKind = 'competitors' | 'prices' | 'figures' | 'complaints' | 'news';

/** A page the web search found, waiting for a person to keep it or drop it. */
export interface WebResult {
  id: string;
  kind: WebResultKind;
  url: string;
  title: string;
  extract: string;
  publisher: string;
  publishedAt: string | null;
  foundAt: string;
}

export interface WebSearchState {
  /** False until the deployment holds the search service's key. */
  configured: boolean;
  runsLeft: number;
  lastRunAt: string | null;
  results: WebResult[];
}

export function getWebResults(scope: { market: string; place: string }): Promise<WebSearchState> {
  return callApi('web-search-results', scope);
}

export function runWebSearch(scope: { market: string; place: string }): Promise<{ added: number; failedSearches: number }> {
  return callApi('web-search-run', scope);
}

export function decideWebResults(ids: string[], decision: 'keep' | 'drop'): Promise<{ decided: number }> {
  return callApi('web-search-decide', { ids, decision });
}

export function listProjects(input: { status: string; search: string; limit: number; market: string; place: string }): Promise<{
  projects: ResearchProject[];
  hasMore: boolean;
}> {
  return callApi('research-projects-page', input);
}

export function getProject(id: string): Promise<ResearchRecord> {
  return callApi('research-project-get', { id });
}

export function saveProject(input: ProjectInput): Promise<{ id: string }> {
  return callApi('research-project-save', input);
}

export function moveProject(id: string, transition: Transition): Promise<{ id: string; status: ResearchStatus }> {
  return callApi('research-project-transition', { id, transition });
}

export function saveItem(input: {
  projectId: string;
  id?: string;
  kind: ItemKind;
  body: string;
  state?: string;
  note?: string;
}): Promise<{ id: string }> {
  return callApi('research-item-save', input);
}

export function saveFinding(input: {
  projectId: string;
  id?: string;
  body: string;
  certainty: Certainty;
  questionId: string | null;
  sourceIds: string[];
}): Promise<{ id: string }> {
  return callApi('research-finding-save', input);
}

export function removeRecord(projectId: string, id: string, what: 'item' | 'finding'): Promise<{ id: string }> {
  return callApi(what === 'item' ? 'research-item-delete' : 'research-finding-delete', { projectId, id });
}

export function saveValidation(input: {
  projectId: string;
  hypothesisId: string;
  findingId: string | null;
  outcome: Outcome;
  note: string;
}): Promise<{ id: string }> {
  return callApi('research-validation-save', input);
}

export interface NamedRecord {
  id: string;
  title: string;
}

/** The ideas a project can start from, newest first. */
export async function listIdeas(): Promise<NamedRecord[]> {
  const page = await callApi<{ ideas?: NamedRecord[] }>('ideas-page', { status: 'all', limit: 100 });
  return (page.ideas ?? []).map(({ id, title }) => ({ id, title }));
}
