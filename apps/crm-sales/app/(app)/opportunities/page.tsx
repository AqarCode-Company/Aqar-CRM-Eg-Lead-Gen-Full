import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { OpportunitiesGate } from './OpportunitiesGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Opportunities · AqarCode CRM',
        description: 'Sales opportunity board and table with stages, values and status transitions.',
      }
    : {
        title: 'الفرص · AqarCode CRM',
        description: 'لوحة الفرص البيعية بمراحلها وقيمها مع عرض جدولي ومسار تغيير المرحلة.',
      };
}

export default function OpportunitiesPage() {
  return <OpportunitiesGate />;
}
