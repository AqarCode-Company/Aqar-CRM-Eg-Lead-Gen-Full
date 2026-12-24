import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { SolutionsGate } from './SolutionsGate';

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get('locale')?.value === 'en' ? 'en' : 'ar';
  const title = locale === 'en' ? 'Solutions · AqarCode Solution Studio' : 'الحلول · AqarCode Solution Studio';
  const description = locale === 'en'
    ? 'The solutions this workspace holds, each with its brief, its requirements and its risks.'
    : 'الحلول اللي مساحة العمل بتحتفظ بيها، كل واحد بموجزه ومتطلباته ومخاطره.';
  return { title, description, openGraph: { title, description, locale: locale === 'en' ? 'en_US' : 'ar_EG', type: 'website' } };
}

export default function SolutionsPage() {
  return <SolutionsGate />;
}
