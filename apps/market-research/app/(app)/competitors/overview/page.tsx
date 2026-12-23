import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { CompetitorsOverviewGate } from './CompetitorsOverviewGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Competitors overview · AqarCode Market Research',
        description: 'Competitor totals, breakdowns by status and type, and recent dates.',
      }
    : {
        title: 'ملخص المنافسين · AqarCode Market Research',
        description: 'إجماليات المنافسين، التوزيع حسب الحالة والنوع، والتواريخ الأخيرة في مساحة عمل AqarCode.',
      };
}

export default function CompetitorsOverviewPage() {
  return <CompetitorsOverviewGate />;
}
