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
