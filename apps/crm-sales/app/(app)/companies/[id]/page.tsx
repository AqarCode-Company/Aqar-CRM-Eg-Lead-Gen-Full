import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { CompanyDetailGate } from './CompanyDetailGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Company profile · AqarCode CRM',
        description: 'Company details, contacts, opportunities, activities and attachments in one view.',
      }
    : {
        title: 'ملف الشركة · AqarCode CRM',
        description: 'بيانات الشركة وجهات الاتصال والفرص والأنشطة والمرفقات في شاشة واحدة.',
      };
}

export default function CompanyDetailPage() {
  return <CompanyDetailGate />;
}
