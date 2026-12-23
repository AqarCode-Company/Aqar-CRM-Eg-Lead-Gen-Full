import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { LoginGate } from './LoginGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Sign in · AqarCode Commercial Hub',
        description: 'Sign in to your AqarCode Commercial Hub workspace.',
        robots: { index: false, follow: false },
      }
    : {
        title: 'تسجيل الدخول · AqarCode Commercial Hub',
        description: 'تسجيل الدخول إلى مساحة عمل AqarCode Commercial Hub.',
        robots: { index: false, follow: false },
      };
}

/** Public authentication boundary: deliberately outside the authenticated (app) shell. */
export default function LoginPage() {
  return <LoginGate />;
}
