import { callApi } from '@aqar/api-client';

/**
 * The evidence library's data layer.
 *
 * The actions are the ones migration 0001 and 0038 already support, read through the four handlers
 * in `api/_lib/evidence.ts` (`evidence-library-page`, `evidence-source-save`, `evidence-link-save`,
 * `evidence-link-delete`). The API derives the workspace from the verified session, so nothing here
 * sends a workspace id and a caller cannot ask for another workspace's evidence.
 *
 * No new table: `crm.evidence_sources` owns provenance and `crm.competitor_evidence_links` says what
 * each source supports. This file only shapes that into what the screen draws.
 */
export interface EvidenceCitation {
  id: string;
  entityType: string;
  entityId: string;
  capabilityKey: string | null;
  label: string | null;
  createdAt: string;
}

export interface EvidenceSource {
  id: string;
  url: string;
  title: string | null;
  sourceType: string | null;
  publisher: string | null;
  notes: string | null;
  fetchedAt: string | null;
  createdAt: string;
  updatedAt: string;
  citationCount: number;
  /** Set while the page shows other figures than when a person last looked. */
  pageChangedAt?: string | null;
  pageError?: 'gone' | 'refused' | 'no_answer' | null;
  citations: EvidenceCitation[];
}

export interface EvidenceSummary {
  sources: number;
  links: number;
  uncitedSources: number;
  byEntityType: Record<string, number>;
}

export interface EvidenceLibrary {
  sources: EvidenceSource[];
  summary: EvidenceSummary;
  limit: number;
}

export interface EvidenceQuery {
  search?: string;
  entityType?: string;
  sourceType?: string;
  limit?: number;
}

export async function fetchEvidenceLibrary(query: EvidenceQuery = {}): Promise<EvidenceLibrary> {
  const result = await callApi<{ sources?: unknown; summary?: unknown; limit?: unknown }>(
    'evidence-library-page',
    { ...query },
  );
  const summary = (result.summary ?? {}) as Partial<EvidenceSummary>;
  return {
    sources: Array.isArray(result.sources) ? (result.sources as EvidenceSource[]) : [],
    summary: {
      sources: Number(summary.sources ?? 0),
      links: Number(summary.links ?? 0),
      uncitedSources: Number(summary.uncitedSources ?? 0),
      byEntityType: (summary.byEntityType ?? {}) as Record<string, number>,
    },
    limit: Number(result.limit ?? 50),
  };
}

export interface EvidenceSourceInput {
  id?: string;
  url?: string;
  title?: string;
  publisher?: string;
  sourceType?: string;
  notes?: string;
  fetchedAt?: string | null;
}

export async function saveEvidenceSource(input: EvidenceSourceInput): Promise<EvidenceSource> {
  const result = await callApi<{ source?: unknown }>('evidence-source-save', { ...input });
  if (!result.source) throw new Error('The source was not returned.');
  return result.source as EvidenceSource;
}

export interface EvidenceLinkInput {
  sourceId: string;
  entityType: string;
  entityId: string;
  capabilityKey?: string;
}

export async function citeEvidence(input: EvidenceLinkInput): Promise<{ alreadyLinked: boolean }> {
  const result = await callApi<{ alreadyLinked?: unknown }>('evidence-link-save', { ...input });
  return { alreadyLinked: Boolean(result.alreadyLinked) };
}

export async function withdrawCitation(id: string): Promise<void> {
  await callApi('evidence-link-delete', { id });
}

/** A cited page whose figures moved, with what left it, what came, and the records that cite it. */
export interface ChangedPage {
  url: string;
  changedAt: string;
  before: string[];
  now: string[];
  records: { kind: 'price' | 'source'; name: string | null; competitorId: string | null }[];
}

export async function listPageChanges(): Promise<ChangedPage[]> {
  const result = await callApi<{ pages?: ChangedPage[] }>('page-changes', {});
  return result.pages ?? [];
}

export async function reviewPageChange(url: string): Promise<void> {
  await callApi('page-change-review', { url });
}
