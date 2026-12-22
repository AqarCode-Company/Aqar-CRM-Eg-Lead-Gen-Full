import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { WebsitesPricingGate } from './WebsitesPricingGate';

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get('locale')?.value === 'en' ? 'en' : 'ar';
  const title = locale === 'en' ? 'Website pricing · AqarCode Commercial Hub' : 'أسعار الموقع · AqarCode Commercial Hub';
  const description = locale === 'en'
    ? 'Manage the published plans and add-ons in the website price list.'
    : 'إدارة الباقات والإضافات المنشورة في قائمة أسعار الموقع.';
  return { title, description, openGraph: { title, description, locale: locale === 'en' ? 'en_US' : 'ar_EG', type: 'website' } };
}

export default function WebsitesPricingPage() {
  return <WebsitesPricingGate />;
}
