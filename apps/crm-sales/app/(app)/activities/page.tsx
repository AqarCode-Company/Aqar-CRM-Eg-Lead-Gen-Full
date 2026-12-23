import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { ActivitiesGate } from './ActivitiesGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Activities · AqarCode CRM',
        description: 'Company activity log: calls, messages, meetings and their outcomes.',
      }
    : {
        title: 'الأنشطة · AqarCode CRM',
        description: 'سجل الأنشطة المرتبطة بالشركات: مكالمات ورسائل واجتماعات ونتائجها.',
      };
}

export default function ActivitiesPage() {
  return <ActivitiesGate mode="activities" />;
}
