/**
 * The prospects view's calls. Every one is a live query: the counts on the funnel and the rows in the
 * list come from the same filters, so a move shows up in both the moment it lands.
 */
import { callApi } from '@aqar/api-client';

export type ProspectBucket = 'likely' | 'responded' | 'implemented' | 'excluded';

export interface ProspectFilters {
  bucket: ProspectBucket | '';
  governorateId: string;
  sourceId: string;
  website: '' | 'yes' | 'no' | 'stale';
  lastContact: '' | 'never' | '7' | '30' | '90';
  search: string;
  /** The header's market and place. */
  market?: string;
  place?: string;
}

export interface ProspectBucketCount {
  key: ProspectBucket;
  label: string;
  codes: string[];
  count: number;
}

export interface ProspectOverview {
  total: number;
  buckets: ProspectBucketCount[];
  stages: Record<string, number>;
  governorates: Array<{ id: string; label: string; count: number }>;
  sources: Array<{ id: string; label: string; count: number }>;
}

export interface ProspectRow {
  id: string;
  name: string;
  region: string | null;
  source: string | null;
  hasWebsite: boolean;
  websiteStatus: string | null;
  phone: string | null;
  stageCode: string;
  bucket: ProspectBucket | null;
  lastContactAt: string | null;
  nextAction: string | null;
  nextActionDueAt: string | null;
}

export interface ProspectsPage {
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  items: ProspectRow[];
}

export async function fetchProspectOverview(filters: ProspectFilters): Promise<ProspectOverview> {
  return callApi<ProspectOverview>('prospects-overview', filters);
}

/** One part of the place in force: a direction, a governorate, a city or an area. */
export interface CoveragePart {
  /** What the header would hold to open this part, or null for a place that was only typed as text. */
  place: string | null;
  direction: string | null;
  nameAr: string | null;
  nameEn: string | null;
  total: number;
  contacted: number;
  /** Has no site of its own, or one that is out of date. */
  need: number;
  /** Not spoken to yet, needs a site, and has a phone. */
  ready: number;
  /** Recorded competitors that work there, or null for a place that was only typed as text. */
  competitors: number | null;
  /** How promising it is beside the other parts, out of 100. */
  score: number;
}

export interface ProspectCoverage {
  total: number;
  contacted: number;
  parts: CoveragePart[];
}

export async function fetchProspectCoverage(scope: { market: string; place: string }): Promise<ProspectCoverage> {
  return callApi<ProspectCoverage>('prospects-coverage', scope);
}

export async function fetchProspects(
  filters: ProspectFilters,
  page: number,
  pageSize: number,
): Promise<ProspectsPage> {
  return callApi<ProspectsPage>('prospects-list', { ...filters, page, pageSize });
}

export async function setProspectStage(
  companyId: string,
  stageCode: string,
): Promise<{ companyId: string; stageCode: string; bucket: ProspectBucket | null }> {
  return callApi('prospect-stage', { companyId, stageCode });
}
