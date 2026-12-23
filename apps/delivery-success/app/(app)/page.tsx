import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { HomeGate } from './HomeGate';

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get('locale')?.value === 'en' ? 'en' : 'ar';
  const title = locale === 'en' ? 'Home · AqarCode Delivery & Success' : 'الرئيسية · AqarCode Delivery & Success';
  const description = locale === 'en'
    ? 'Delivery & Success: onboarding and delivery on the signed-in AqarCode workspace.'
    : 'التسليم والنجاح: التأهيل والتسليم على مساحة عمل AqarCode المسجّل عليها.';
  return { title, description, openGraph: { title, description, locale: locale === 'en' ? 'en_US' : 'ar_EG', type: 'website' } };
}

/**
 * Delivery & Success - the home route.
 *
 * The capability still lives in the legacy application until its screens are extracted with
 * parity; this route is the application's own front door, and it reads the workspace the visitor
 * is signed in to rather than a placeholder card.
 */
export default function HomePage() {
  return <HomeGate />;
}
