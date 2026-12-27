'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';

/** Redirects signed-in users into the workspace; renders LoginScreen only after sign-out resolves. */
export function LoginGate() {
  const { authReady, user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (authReady && user) {
      router.replace('/competitors');
    }
  }, [authReady, user, router]);

  if (!authReady || user) return <LoadingState rows={6} />;
  return <LoginScreen />;
}
