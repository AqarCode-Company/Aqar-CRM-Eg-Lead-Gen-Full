import type { Metadata } from 'next';
import { LoginScreen } from '@aqar/auth/login-screen';

export const metadata: Metadata = {
  title: 'Sign in · AqarCode Growth & Operations',
  description: 'Sign in to your AqarCode Growth & Operations workspace.',
  robots: { index: false, follow: false },
};

/** Public authentication boundary: deliberately outside the authenticated (app) shell. */
export default function SignInPage() {
  return <LoginScreen />;
}
