import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { CompetitorInsightsViewGate } from './CompetitorInsightsViewGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Competitor insights · AqarCode Market Research',
        description: 'Insights and findings extracted across tracked competitors.',
      }
    : {
        title: 'رؤى المنافسين · AqarCode Market Research',
        description: 'ملخص الرؤى والملاحظات المستخرجة حول المنافسين.',
      };
}

export default function Page() {
  return <CompetitorInsightsViewGate />;
}
