import { callApi } from '@aqar/api-client';

/**
 * The conversion dialog only needs opportunity ids and titles. They come from the
 * `query` action, and the server scopes the rows to the verified workspace.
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
