import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { SignInGate } from './SignInGate';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Sign in · AqarCode Growth & Operations',
        description: 'Sign in to your AqarCode Growth & Operations workspace.',
        robots: { index: false, follow: false },
      }
    : {
        title: 'تسجيل الدخول · AqarCode Growth & Operations',
        description: 'سجّل الدخول إلى مساحة عمل النمو والعمليات في AqarCode.',
        robots: { index: false, follow: false },
      };
}

/** Public authentication boundary: deliberately outside the authenticated (app) shell. */
export default function SignInPage() {
  return <SignInGate />;
}
