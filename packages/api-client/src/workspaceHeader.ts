import { callApi, type DocumentData } from './index';

/**
 * What the shared header asks the server, in every application.
 *
 * The legacy client carried the reminders bell and the record search on every screen. Both read
 * through this file, so the seven headers count the same activities and find the same records. The
 * API derives the workspace from the verified token, so neither call names an owner.
 */
export interface WorkspaceReminders {
  overdueCount: number;
  dueTodayCount: number;
  upcomingCount: number;
  items: Array<{ id: string; summary: string; companyName?: string | null; dueAt?: Date | null }>;
}

function dateOrNull(value: unknown): Date | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Unfinished follow-ups inside the next seven days, split into overdue, due today and the rest. */
export async function fetchWorkspaceReminders(signal?: AbortSignal): Promise<WorkspaceReminders> {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const next7Days = new Date(endOfToday.getTime() + 7 * 86400000);
  const result = await callApi<{
    overdueCount?: number;
    dueTodayCount?: number;
    upcomingCount?: number;
    items?: Array<{ id: string; data: DocumentData }>;
  }>('notifications', {
    startOfToday: startOfToday.toISOString(),
    endOfToday: endOfToday.toISOString(),
    next7Days: next7Days.toISOString(),
  }, signal);
  return {
    overdueCount: Number(result.overdueCount ?? 0),
    dueTodayCount: Number(result.dueTodayCount ?? 0),
    upcomingCount: Number(result.upcomingCount ?? 0),
    items: (result.items ?? []).map((item) => ({
      id: item.id,
      summary: String(item.data.summary ?? ''),
      companyName: item.data.companyName ? String(item.data.companyName) : null,
      dueAt: dateOrNull(item.data.dueAt),
    })),
  };
}

export interface GlobalSearchResult {
  type: 'company' | 'contact' | 'opportunity';
  id: string;
  companyId: string | null;
  label: string;
  secondary: string | null;
}

/** Companies, contacts and opportunities by name. The server scopes the search and caps the answer. */
export async function searchGlobalRecords(term: string, signal?: AbortSignal): Promise<GlobalSearchResult[]> {
  const result = await callApi<{ results?: GlobalSearchResult[] }>('global-search', { query: term }, signal);
  return result.results ?? [];
}
