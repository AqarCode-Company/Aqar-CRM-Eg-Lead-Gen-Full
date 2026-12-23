import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { CompetitorsGate } from './CompetitorsGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Competitors · AqarCode Market Research',
        description: 'Competitor directory and market intelligence in the AqarCode workspace.',
      }
    : {
        title: 'المنافسون · AqarCode Market Research',
        description: 'دليل المنافسين وذكاء السوق داخل مساحة عمل AqarCode.',
      };
}

export default function CompetitorsPage() {
  return <CompetitorsGate />;
}
