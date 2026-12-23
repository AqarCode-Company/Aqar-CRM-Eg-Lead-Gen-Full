import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { ReportsGate } from './ReportsGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Reports · AqarCode Growth & Operations',
        description: 'Search and filter the audit log and activity reports.',
      }
    : {
        title: 'التقارير · AqarCode Growth & Operations',
        description: 'سجل التعديلات وتقارير النشاط مع البحث والتصفية.',
      };
}

export default function ReportsPage() {
  return <ReportsGate />;
}
