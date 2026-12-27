import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { ClientOfferView } from '../../features/proposals/ClientOfferView';

/**
 * The page a client opens from their private link, with no account and no shell.
 *
 * The secret is after `#` in the address, so it never reaches this server, a log or another site.
 * The page therefore renders the same for everyone and reads the proposal from the browser.
 */
export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get('locale')?.value === 'en' ? 'en' : 'ar';
  return {
    title: locale === 'en' ? 'Your proposal · AqarCode' : 'عرض السعر الخاص بك · AqarCode',
    description: locale === 'en' ? 'Read the proposal and send your decision.' : 'اقرأ العرض وابعت قرارك.',
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

export default function ClientOfferPage() {
  return <ClientOfferView />;
}
