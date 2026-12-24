import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { BriefsGate } from './BriefsGate';

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get('locale')?.value === 'en' ? 'en' : 'ar';
  const title = locale === 'en' ? 'Solution briefs · AqarCode Solution Studio' : 'موجزات الحلول · AqarCode Solution Studio';
  const description = locale === 'en'
    ? 'The solution briefs this workspace holds, with their requirements, scope, feasibility and risks.'
    : 'موجزات الحلول في مساحة العمل، بمتطلباتها ونطاقها وجدواها ومخاطرها.';
  return { title, description, openGraph: { title, description, locale: locale === 'en' ? 'en_US' : 'ar_EG', type: 'website' } };
}

export default function BriefsPage() {
  return <BriefsGate />;
}
