import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { LoginGate } from './LoginGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Sign in · AqarCode Solution Studio',
        description: 'Sign in to your AqarCode Solution Studio workspace.',
      }
    : {
        title: 'تسجيل الدخول · AqarCode Solution Studio',
        description: 'تسجيل الدخول إلى مساحة عمل AqarCode.',
      };
}

/** Public authentication boundary: deliberately outside the authenticated (app) shell. */
export default function LoginPage() {
  return <LoginGate />;
}
