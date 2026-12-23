import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoginProviders } from './LoginProviders';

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

export default async function LoginPage() {
  // The root layout picks <html lang dir> from this cookie, so the sign-in screen has to start from
  // the same value: reading it only in the browser left the first client render disagreeing with
  // the server's HTML for anyone whose saved locale was not the default.
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return (
    <LoginProviders initialLocale={locale}>
      <LoginScreen />
    </LoginProviders>
  );
}
