/**
 * Ideas: hypotheses with their own lifecycle. Every call goes through the authenticated API,
 * which owns workspace scoping, the transition rules and the audit trail.
 */
import { callApi } from '@aqar/api-client';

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

export function convertIdea(
  id: string,
  targetType: 'opportunity',
  targetId: string,
): Promise<{ id: string; status: string; convertedType: string; convertedId: string; alreadyConverted?: boolean }> {
  return callApi('idea-convert', { id, targetType, targetId });
}
