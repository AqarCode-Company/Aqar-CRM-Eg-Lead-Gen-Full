import { callApi } from '@aqar/api-client';

/**
 * The conversion dialog only needs opportunity ids and titles. The legacy CRM service reads them
 * through the Firestore-shaped query API, which the shared client translates to the same `query`
 * action used here — the server scopes the rows to the verified workspace either way.
 */
export interface OpportunitySummary {
  id: string;
  title: string;
}

export async function listOpportunitiesForConversion(maxRows = 150): Promise<OpportunitySummary[]> {
  const result = await callApi<{ docs: Array<{ id: string; data: Record<string, unknown> }> }>('query', {
    collection: 'opportunities',
    where: [],
    orderBy: [{ field: 'updatedAt', direction: 'desc' }],
    limit: maxRows,
    startAfter: null,
  });
  return result.docs
    .filter((doc) => doc.data.isDeleted !== true)
    .map((doc) => ({ id: doc.id, title: typeof doc.data.title === 'string' ? doc.data.title : '' }));
}
