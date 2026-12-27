/** The rounds of attempts with clients who have not answered. The server reads them from the logged conversation. */
import { callApi } from '@aqar/api-client';

export type FollowupState = 'replied' | 'decide' | 'due' | 'waiting';

export interface FollowupRow {
  id: string;
  name: string;
  state: FollowupState;
  /** Attempts in the round that is open now. */
  attempts: number;
  lastChannel: string | null;
  lastSaid: string | null;
  lastOutAt: string | null;
  lastInAt: string | null;
  nextAt: string | null;
}

export interface Followups {
  counts: Record<FollowupState, number>;
  attemptsPerRound: number;
  items: FollowupRow[];
}

export async function fetchFollowups(scope: { market: string; place: string }): Promise<Followups> {
  return callApi<Followups>('followups-list', scope);
}

export async function restartFollowup(companyId: string): Promise<void> {
  await callApi('followup-restart', { companyId });
}
