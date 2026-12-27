/**
 * Ideas: hypotheses with their own lifecycle. Every call goes through the authenticated API,
 * which owns workspace scoping, the transition rules and the audit trail.
 */
import { callApi } from '@aqar/api-client';

/** A research project started from an idea. Market Research owns it and opens it. */
export interface IdeaResearch {
  id: string;
  title: string;
  status: string;
  questionCount: number;
  openQuestionCount: number;
  findingCount: number;
}

export async function listIdeaResearch(ideaId: string): Promise<IdeaResearch[]> {
  const page = await callApi<{ projects: IdeaResearch[] }>('research-projects-page', { ideaId, status: 'all', limit: 50 });
  return page.projects;
}

/** Mirrors api/_lib/ideas.ts IDEA_STATUSES; the server is the enforcement point. */
export const IDEA_STATUSES = [
  'draft',
  'submitted',
  'under_review',
  'validated',
  'rejected',
  'parked',
  'converted',
  'archived',
] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];

export const IDEA_ORIGINS = [
  'user',
  'customer_feedback',
  'competitor_gap',
  'research_finding',
  'support_issue',
  'other',
] as const;
export type IdeaOrigin = (typeof IDEA_ORIGINS)[number];

/** Mirrors api/_lib/ideas.ts IDEA_TRANSITIONS for the buttons a screen may show. */
export const IDEA_NEXT_TRANSITIONS: Record<IdeaStatus, Array<{ transition: string; requires: 'reason' | 'validationNotes' | null }>> = {
  draft: [{ transition: 'submit', requires: null }],
  submitted: [{ transition: 'review', requires: null }],
  under_review: [
    { transition: 'validate', requires: 'validationNotes' },
    { transition: 'reject', requires: 'reason' },
    { transition: 'park', requires: 'reason' },
  ],
  validated: [],
  rejected: [{ transition: 'archive', requires: null }],
  parked: [
    { transition: 'reopen', requires: null },
    { transition: 'archive', requires: null },
  ],
  converted: [],
  archived: [],
};

/** A sector of the taxonomy `crm.sectors`, which is the only one this product has (decision 6). */
export interface SectorRef {
  id: string;
  nameAr: string;
  nameEn: string;
}

/**
 * An evaluation, or null when the idea has never been scored.
 *
 * The sector is the one the score was given against, and it is a snapshot: an idea moved to another
 * sector keeps the score it earned in the first one, so two ideas in one sector are compared on the
 * same rubric and not across it.
 */
export interface IdeaEvaluation {
  impact: number;
  confidence: number;
  effort: number;
  score: number;
  sectorId: string | null;
  notes: string | null;
  evaluatedAt: string | null;
  evaluatedBy: string | null;
}

export interface Idea {
  id: string;
  title: string;
  summary: string | null;
  problemStatement: string | null;
  hypothesis: string | null;
  targetAudience: string | null;
  expectedValue: string | null;
  origin: IdeaOrigin;
  originDetail: string | null;
  sectorId: string | null;
  companyId: string | null;
  priority: number;
  status: IdeaStatus;
  decisionReason: string | null;
  validationNotes: string | null;
  convertedType: string | null;
  convertedId: string | null;
  /** The conversion target's title, resolved by the server; null when the target is gone. */
  convertedTitle: string | null;
  convertedAt: string | null;
  /** The sector the idea belongs to, resolved from the taxonomy by the server. */
  sector: SectorRef | null;
  evaluation: IdeaEvaluation | null;
  /** The sector the evaluation was given in, resolved from the taxonomy. */
  evaluationSector: SectorRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface IdeaPage {
  ideas: Idea[];
  hasMore: boolean;
  nextCursor: { updatedAt: string; id: string } | null;
}

export interface IdeaInput {
  id?: string;
  title?: string;
  summary?: string;
  problemStatement?: string;
  hypothesis?: string;
  targetAudience?: string;
  expectedValue?: string;
  origin?: IdeaOrigin;
  originDetail?: string;
  sectorId?: string | null;
  companyId?: string | null;
  priority?: number;
}

export function listIdeas(input: {
  status?: string;
  origin?: string;
  sectorId?: string;
  companyId?: string;
  /** The market and the place in the header. */
  market?: string;
  place?: string;
  search?: string;
  limit?: number;
  cursor?: { updatedAt: string; id: string } | null;
}): Promise<IdeaPage> {
  return callApi('ideas-page', input);
}

export function getIdea(id: string): Promise<{ idea: Idea }> {
  return callApi('idea-get', { id });
}

export function saveIdea(input: IdeaInput): Promise<{ idea: Idea }> {
  return callApi('idea-save', input);
}

export function transitionIdea(
  id: string,
  transition: string,
  extra: { reason?: string; validationNotes?: string } = {},
): Promise<{ id: string; status: IdeaStatus }> {
  return callApi('idea-transition', { id, transition, ...extra });
}

/**
 * Score an idea. The server stores the criteria, the sector they were given in and the audit row in
 * one statement, so a score is never recorded without the record of who gave it.
 */
export function evaluateIdea(input: {
  id: string;
  impact: number;
  confidence: number;
  effort: number;
  notes?: string;
  /** Omit to keep the idea's own sector; null to score it without one. */
  sectorId?: string | null;
}): Promise<{ idea: Idea }> {
  return callApi('idea-evaluate', input);
}

/** The types an idea can be filed under. Businesses and niches share the table and are left out. */
export async function listSectors(): Promise<SectorRef[]> {
  const result = await callApi<{ docs: Array<{ id: string; data: { nameAr?: string; nameEn?: string; level?: string } }> }>('query', {
    collection: 'sectors',
    orderBy: [{ field: 'sortOrder', direction: 'asc' }],
    limit: 200,
  });
  return result.docs.filter((doc) => (doc.data.level ?? 'type') === 'type').map((doc) => ({
    id: doc.id,
    nameAr: String(doc.data.nameAr ?? doc.data.nameEn ?? doc.id),
    nameEn: String(doc.data.nameEn ?? doc.data.nameAr ?? doc.id),
  }));
}

export function convertIdea(
  id: string,
  targetType: 'opportunity',
  targetId: string,
): Promise<{ id: string; status: string; convertedType: string; convertedId: string; alreadyConverted?: boolean }> {
  return callApi('idea-convert', { id, targetType, targetId });
}
