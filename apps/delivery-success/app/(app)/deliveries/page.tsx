import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { DeliveriesGate } from './DeliveriesGate';

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get('locale')?.value === 'en' ? 'en' : 'ar';
  const title = locale === 'en' ? 'Delivery runs · AqarCode Delivery & Success' : 'جولات التسليم · AqarCode Delivery & Success';
  const description = locale === 'en'
    ? 'The playbooks a delivery can start from, and any delivery run by its id.'
    : 'الـplaybooks اللي التسليم بيبدأ منها، وأي جولة تسليم برقمها.';
  return { title, description, openGraph: { title, description, locale: locale === 'en' ? 'en_US' : 'ar_EG', type: 'website' } };
}

export default function DeliveriesPage() {
  return <DeliveriesGate />;
}
