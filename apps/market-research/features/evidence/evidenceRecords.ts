import { callApi } from '@aqar/api-client';
import type { Locale } from '@aqar/i18n';

/** The record and source types the API accepts, named for a reader in both languages. */
export const RECORD_TYPE_LABELS: Record<Locale, Record<string, string>> = {
  en: {
    competitor: 'Competitor',
    service: 'Service',
    presence: 'Market presence',
    digital: 'Digital presence',
    pricing: 'Price',
    review: 'Review',
    need: 'Market need',
    pain: 'Market pain',
    finding: 'Finding',
  },
  ar: {
    competitor: 'منافس',
    service: 'خدمة',
    presence: 'تواجد في السوق',
    digital: 'تواجد رقمي',
    pricing: 'سعر',
    review: 'تقييم',
    need: 'احتياج في السوق',
    pain: 'مشكلة في السوق',
    finding: 'اكتشاف',
  },
};

export const SOURCE_TYPE_LABELS: Record<Locale, Record<string, string>> = {
  en: {
    competitor_page: 'Competitor page',
    product_page: 'Product page',
    news: 'News',
    reddit: 'Reddit',
    job_post: 'Job post',
    sector_analysis: 'Sector analysis',
    other: 'Other',
  },
  ar: {
    competitor_page: 'صفحة منافس',
    product_page: 'صفحة منتج',
    news: 'خبر',
    reddit: 'Reddit',
    job_post: 'إعلان وظيفة',
    sector_analysis: 'تحليل قطاع',
    other: 'أخرى',
  },
};

/** Where each record type is stored, and the fields that name one of its records, best first. */
const RECORDS: Record<string, { collection: string; names: string[] }> = {
  competitor: { collection: 'competitors', names: ['displayName', 'nameAr', 'nameEn'] },
  service: { collection: 'competitorServices', names: ['nameAr', 'nameEn'] },
  presence: { collection: 'competitorMarketPresence', names: ['businessSegment', 'cityId', 'countryId'] },
  digital: { collection: 'competitorDigitalPresence', names: ['websiteStatus'] },
  pricing: { collection: 'competitorPricingObservations', names: ['packageName', 'rawText'] },
  review: { collection: 'competitorReviews', names: ['platform'] },
  need: { collection: 'marketNeeds', names: ['need'] },
  pain: { collection: 'marketPains', names: ['pain'] },
  finding: { collection: 'competitorFindings', names: ['title'] },
};

export interface CitableRecord {
  id: string;
  label: string;
}

type Doc = { id: string; data: Record<string, unknown> };

async function readAll(collection: string): Promise<Doc[]> {
  const result = await callApi<{ docs?: Doc[] }>('query', {
    collection,
    orderBy: [{ field: 'createdAt', direction: 'desc' }],
    limit: 500,
  });
  return (result.docs ?? []).filter((doc) => doc.data.isDeleted !== true);
}

function nameOf(doc: Doc, fields: string[]): string {
  for (const field of fields) {
    const value = doc.data[field];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

/**
 * The records of one type a source can be cited against, newest first.
 *
 * A price or a review has no name of its own that says whose it is, so a record that belongs to a
 * competitor carries the competitor's name in front.
 */
export async function listCitableRecords(entityType: string): Promise<CitableRecord[]> {
  const spec = RECORDS[entityType];
  if (!spec) return [];
  const docs = await readAll(spec.collection);
  const owned = entityType !== 'competitor' && docs.some((doc) => typeof doc.data.competitorId === 'string');
  const competitors = owned ? await readAll('competitors') : [];
  const owners = new Map(competitors.map((doc) => [doc.id, nameOf(doc, RECORDS.competitor?.names ?? [])]));
  return docs.map((doc) => {
    const owner = owners.get(String(doc.data.competitorId ?? '')) ?? '';
    return { id: doc.id, label: [owner, nameOf(doc, spec.names)].filter(Boolean).join(' · ') || doc.id };
  });
}
