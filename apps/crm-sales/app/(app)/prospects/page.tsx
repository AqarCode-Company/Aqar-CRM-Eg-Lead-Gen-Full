import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { ProspectsGate } from './ProspectsGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Prospects · AqarCode CRM',
        description: 'Prospect directory with pipeline stages and inline stage updates.',
      }
    : {
        title: 'الفرص المحتملة · AqarCode CRM',
        description: 'دليل الشركات المحتملة مع مراحل المسار وإمكانية تعديل المرحلة.',
      };
}

export default function ProspectsPage() {
  return <ProspectsGate />;
}
