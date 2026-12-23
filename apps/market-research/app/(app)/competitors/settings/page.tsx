import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { CompetitorSettingsViewGate } from './CompetitorSettingsViewGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Competitor settings · AqarCode Market Research',
        description: 'Review similarly named competitors and the rules that flagged them.',
      }
    : {
        title: 'إعدادات المنافسين · AqarCode Market Research',
        description: 'مراجعة المنافسين ذوي الأسماء المتشابهة وقواعد اكتشافهم.',
      };
}

export default function Page() {
  return <CompetitorSettingsViewGate />;
}
