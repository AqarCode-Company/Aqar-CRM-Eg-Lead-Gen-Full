/**
 * Work matching. He pastes a post he found, the CRM scores it against the skills he actually has,
 * and says whether to take it, ask a question first, or pass. Nothing is scraped from a platform.
 */
import { callApi } from '@aqar/api-client';

export type Skill = { name: string; aliases: string[]; weight: 1 | 2 | 3 };
export type Verdict = 'take' | 'ask' | 'pass';
export type PostStatus = 'new' | 'shortlisted' | 'applied' | 'dropped';

export type RedFlag = { kind: 'red-flag'; code: string; detail: string };

export interface ScoredPost {
  id: string;
  title: string;
  body: string;
  sourceUrl: string | null;
  budget: string | null;
  status: PostStatus;
  createdAt: string;
  score: number;
  verdict: Verdict;
  matched: string[];
  missingCore: string[];
  redFlags: RedFlag[];
}

export interface WorkMatchingOverview {
  skills: Skill[];
  posts: ScoredPost[];
  counts: { total: number; take: number; ask: number; pass: number; shortlisted: number };
}

export async function fetchWorkMatching(signal?: AbortSignal): Promise<WorkMatchingOverview> {
  const response = await callApi<WorkMatchingOverview>('work-matching', {}, signal);
  return {
    skills: response.skills ?? [],
    posts: response.posts ?? [],
    counts: response.counts ?? { total: 0, take: 0, ask: 0, pass: 0, shortlisted: 0 },
  };
}

export async function addWorkPost(input: {
  title: string;
  body: string;
  sourceUrl?: string | null;
  budget?: string | null;
}): Promise<{ id: string; score: number; verdict: Verdict }> {
  return callApi('work-post-add', input);
}

export async function setWorkPostStatus(id: string, status: PostStatus): Promise<{ id: string; status: PostStatus }> {
  return callApi('work-post-status', { id, status });
}

export async function removeWorkPost(id: string): Promise<{ removed: string }> {
  return callApi('work-post-remove', { id });
}

export async function saveSkillProfile(skills: Skill[]): Promise<{ skills: Skill[] }> {
  return callApi('work-profile-save', { skills });
}
