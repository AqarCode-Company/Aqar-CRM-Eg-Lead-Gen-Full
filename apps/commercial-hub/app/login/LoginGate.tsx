'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';

/** Redirects signed-in users into the workspace; renders LoginScreen otherwise. */
export function LoginGate() {
  const { authReady, user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (authReady && user) {
      router.replace('/websites');
    }
  }, [authReady, user, router]);

  return <LoginScreen />;
}
