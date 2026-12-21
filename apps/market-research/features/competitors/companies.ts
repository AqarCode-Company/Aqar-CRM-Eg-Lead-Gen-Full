import { callApi } from '@aqar/api-client';

export interface CompanyStageSummary {
  id: string;
  currentStageCode: string | null;
}

/**
 * The detail screen needs each linked company's pipeline stage for its links tab. This is the
 * same ids-in read the legacy CRM service issues through the Firestore-shaped client, sent as
 * the `query` action it translates to; the server scopes the rows to the verified workspace.
 */
export async function listCompaniesByIds(companyIds: string[]): Promise<CompanyStageSummary[]> {
  const ids = Array.from(new Set(companyIds.filter(Boolean))).slice(0, 500);
  if (ids.length === 0) return [];
  const result = await callApi<{ docs: Array<{ id: string; data: Record<string, unknown> }> }>('query', {
    collection: 'companies',
    where: [{ field: 'id', op: 'in', value: ids }],
    orderBy: [],
    limit: ids.length,
    startAfter: null,
  });
  return result.docs
    .filter((doc) => doc.data.isDeleted !== true)
    .map((doc) => ({
      id: doc.id,
      currentStageCode: typeof doc.data.currentStageCode === 'string' ? doc.data.currentStageCode : null,
    }));
}
