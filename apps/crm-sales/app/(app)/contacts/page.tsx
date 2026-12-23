import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { ContactsGate } from './ContactsGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Contacts · AqarCode CRM',
        description: 'Directory of contacts linked to companies with search, filtering and export.',
      }
    : {
        title: 'جهات الاتصال · AqarCode CRM',
        description: 'دليل جهات الاتصال المرتبطة بالشركات مع البحث والتصفية والتصدير.',
      };
}

export default function ContactsPage() {
  return <ContactsGate />;
}
