import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { WebsitesGate } from './WebsitesGate';

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get('locale')?.value === 'en' ? 'en' : 'ar';
  const title = locale === 'en' ? 'Website · AqarCode Commercial Hub' : 'الموقع · AqarCode Commercial Hub';
  const description = locale === 'en'
    ? 'Website delivery-kit plans and the project quote builder.'
    : 'باقات كيت التسليم وحاسبة عرض السعر لمشروع الموقع.';
  return { title, description, openGraph: { title, description, locale: locale === 'en' ? 'en_US' : 'ar_EG', type: 'website' } };
}

export default function WebsitesPage() {
  return <WebsitesGate />;
}
