import type { Metadata } from 'next';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoginProviders } from './LoginProviders';

export const metadata: Metadata = {
  title: 'تسجيل الدخول · AqarCode CRM',
  description: 'تسجيل الدخول إلى مساحة عمل AqarCode CRM.',
};

export default function LoginPage() {
  return (
    <LoginProviders>
      <LoginScreen />
    </LoginProviders>
  );
}
