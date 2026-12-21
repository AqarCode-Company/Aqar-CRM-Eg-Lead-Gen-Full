import type { Metadata } from 'next';
import { LoginScreen } from '@aqar/auth/login-screen';

export const metadata: Metadata = {
  title: 'تسجيل الدخول · AqarCode Market Research',
  description: 'تسجيل الدخول إلى مساحة عمل AqarCode.',
};

export default function LoginPage() {
  return <LoginScreen />;
}
