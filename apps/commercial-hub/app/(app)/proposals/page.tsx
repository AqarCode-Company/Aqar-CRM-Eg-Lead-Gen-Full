import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { ProposalsGate } from './ProposalsGate';

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get('locale')?.value === 'en' ? 'en' : 'ar';
  const title = locale === 'en' ? 'Proposals · AqarCode Commercial Hub' : 'عروض الأسعار · AqarCode Commercial Hub';
  const description = locale === 'en'
    ? 'Issue a priced proposal to a client and keep its number, version and decision.'
    : 'إصدار عرض سعر للعميل مع رقمه ونسخته وقراره.';
  return { title, description, openGraph: { title, description, locale: locale === 'en' ? 'en_US' : 'ar_EG', type: 'website' } };
}

export default function ProposalsPage() {
  return <ProposalsGate />;
}
