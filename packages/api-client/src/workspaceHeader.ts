import { callApi, type DocumentData } from './index';

/** A row of the market tree or the place tree, as the header's picker names it. */
export interface ScopeRow {
  id: string;
  nameAr: string;
  nameEn: string;
  parentId: string | null;
}

/**
 * What the shared header asks the server, in every application.
 *
 * The reminders bell and the record search are on every screen. Both read through this file, so the seven headers count the same activities and find the same records. The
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

/** The market tree and the places the header's picker offers. Inactive rows are left out. */
export async function fetchScopeOptions(): Promise<{
  markets: ScopeRow[];
  countries: ScopeRow[];
  regions: Array<ScopeRow & { countryId: string; direction: string | null }>;
}> {
  const reference = await callApi<Record<'sectors' | 'countries' | 'regions', Array<{ id: string; data: DocumentData }>>>(
    'reference-data',
    {},
  );
  const rows = (docs: Array<{ id: string; data: DocumentData }>) =>
    docs
      .filter((row) => row.data.isActive !== false)
      .map((row) => ({
        id: row.id,
        nameAr: String(row.data.nameAr ?? row.data.nameEn ?? ''),
        nameEn: String(row.data.nameEn ?? row.data.nameAr ?? ''),
        parentId: row.data.parentId ? String(row.data.parentId) : null,
        countryId: String(row.data.countryId ?? ''),
        direction: row.data.direction ? String(row.data.direction) : null,
      }));
  return { markets: rows(reference.sectors), countries: rows(reference.countries), regions: rows(reference.regions) };
}

/** What the summary card behind a client's name shows. */
export interface CompanyCardData {
  id: string;
  name: string;
  marketAr: string | null;
  marketEn: string | null;
  placeAr: string | null;
  placeEn: string | null;
  stageAr: string | null;
  stageEn: string | null;
  websiteStatus: string | null;
  phone: string | null;
  contactName: string | null;
  lastContactAt: string | null;
  nextAction: string | null;
  nextActionDueAt: string | null;
  openDeals: number;
}

/** One client's summary, for the card any application shows when its name is hovered. */
export async function fetchCompanyCard(companyId: string): Promise<CompanyCardData> {
  return (await callApi<{ company: CompanyCardData }>('company-card', { companyId })).company;
}

/** The summary behind a proposal, project, competitor or idea name, as `record-card` answers it. */
export interface RecordCardData {
  kind: 'proposal' | 'project' | 'competitor' | 'idea';
  id: string;
  name: string;
  status: string | null;
  facts: { field: string; value: string | number; type: 'text' | 'money' | 'count' | 'date' }[];
}

export async function fetchRecordCard(kind: RecordCardData['kind'], id: string): Promise<RecordCardData> {
  return (await callApi<{ card: RecordCardData }>('record-card', { kind, id })).card;
}
