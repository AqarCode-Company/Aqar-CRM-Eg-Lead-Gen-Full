import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { LoginGate } from './LoginGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Sign in · AqarCode CRM',
        description: 'Sign in to your AqarCode CRM workspace.',
      }
    : {
        title: 'تسجيل الدخول · AqarCode CRM',
        description: 'تسجيل الدخول إلى مساحة عمل AqarCode CRM.',
      };
}

export default function LoginPage() {
  return <LoginGate />;
}
