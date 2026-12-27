import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { MarketPricingGate } from './MarketPricingGate';

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get('locale')?.value === 'en' ? 'en' : 'ar';
  const title = locale === 'en' ? 'Market prices · AqarCode Commercial Hub' : 'أسعار السوق · AqarCode Commercial Hub';
  const description =
    locale === 'en'
      ? 'Our price beside competitors’ for the same service, our packages and dated offers.'
      : 'سعرنا جنب سعر المنافسين لنفس الخدمة، والباقات، والعروض ومواعيدها.';
  return { title, description, openGraph: { title, description, locale: locale === 'en' ? 'en_US' : 'ar_EG', type: 'website' } };
}

export default function MarketPricingPage() {
  return <MarketPricingGate />;
}
