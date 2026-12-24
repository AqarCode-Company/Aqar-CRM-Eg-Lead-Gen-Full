import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { SolutionDetailGate } from './SolutionDetailGate';

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get('locale')?.value === 'en' ? 'en' : 'ar';
  const title = locale === 'en' ? 'Solution · AqarCode Solution Studio' : 'حل · AqarCode Solution Studio';
  const description = locale === 'en'
    ? 'One solution: its brief, the requirements against it and the risks it carries.'
    : 'حل واحد: موجزه، والمتطلبات اللي عليه، والمخاطر اللي حواليه.';
  return { title, description, openGraph: { title, description, locale: locale === 'en' ? 'en_US' : 'ar_EG', type: 'website' } };
}

export default function SolutionPage() {
  return <SolutionDetailGate />;
}
