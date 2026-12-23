import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { CompaniesGate } from './CompaniesGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Companies · AqarCode CRM',
        description: 'Company directory with search, filtering, create, edit and export.',
      }
    : {
        title: 'الشركات · AqarCode CRM',
        description: 'دليل الشركات مع البحث والتصفية والإنشاء والتعديل والتصدير.',
      };
}

export default function CompaniesPage() {
  return <CompaniesGate />;
}
