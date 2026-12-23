import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { LoginScreen } from '@aqar/auth/login-screen';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Sign in · AqarCode Market Research',
        description: 'Sign in to your AqarCode Market Research workspace.',
      }
    : {
        title: 'تسجيل الدخول · AqarCode Market Research',
        description: 'تسجيل الدخول إلى مساحة عمل AqarCode.',
      };
}

export default function LoginPage() {
  return <LoginScreen />;
}
