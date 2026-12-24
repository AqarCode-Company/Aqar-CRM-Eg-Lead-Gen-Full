import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { TemplatesGate } from './TemplatesGate';

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await cookies()).get('locale')?.value === 'en' ? 'en' : 'ar';
  const title = locale === 'en' ? 'Solution templates · AqarCode Solution Studio' : 'قوالب الحلول · AqarCode Solution Studio';
  const description = locale === 'en'
    ? 'The solution templates this workspace has defined and which version of each is published.'
    : 'قوالب الحلول اللي مساحة العمل عرّفتها وأنهي نسخة من كل واحد منشورة.';
  return { title, description, openGraph: { title, description, locale: locale === 'en' ? 'en_US' : 'ar_EG', type: 'website' } };
}

export default function TemplatesPage() {
  return <TemplatesGate />;
}
