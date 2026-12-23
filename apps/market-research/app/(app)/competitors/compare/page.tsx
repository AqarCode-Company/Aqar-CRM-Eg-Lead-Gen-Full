import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { CompetitorCompareGate } from './CompetitorCompareGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Compare competitors · AqarCode Market Research',
        description: 'Compare competitor services, pricing and digital presence.',
      }
    : {
        title: 'مقارنة المنافسين · AqarCode Market Research',
        description: 'مقارنة الخدمات والأسعار والحضور الرقمي للمنافسين.',
      };
}

export default function CompetitorComparePage() {
  return <CompetitorCompareGate />;
}
