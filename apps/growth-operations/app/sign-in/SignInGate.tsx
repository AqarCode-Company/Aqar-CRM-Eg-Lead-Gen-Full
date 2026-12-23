'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';

/** Redirects authenticated users into the workspace; renders LoginScreen otherwise. */
export function SignInGate() {
  const { user, authReady } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (authReady && user) {
      router.replace('/jobs');
    }
  }, [authReady, user, router]);

  return <LoginScreen />;
}
