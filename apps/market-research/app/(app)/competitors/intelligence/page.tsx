import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { MarketIntelligenceGate } from './MarketIntelligenceGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Market intelligence · AqarCode Market Research',
        description: 'Market intelligence signals, gaps and opportunity analysis.',
      }
    : {
        title: 'ذكاء السوق · AqarCode Market Research',
        description: 'مؤشرات ذكاء السوق وتحليل الفجوات والفرص.',
      };
}

export default function Page() {
  return <MarketIntelligenceGate />;
}
