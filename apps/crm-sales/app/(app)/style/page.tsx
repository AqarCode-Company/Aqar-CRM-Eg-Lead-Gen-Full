import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { StyleGuideGate } from './StyleGuideGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? { title: 'Style guide · AqarCode CRM', description: 'The shared page kit, for developers and design.' }
    : { title: 'دليل الاستايل · AqarCode CRM', description: 'عناصر الصفحات المشتركة، للمطورين والتصميم.' };
}

export default function StyleGuidePage() {
  return <StyleGuideGate />;
}
