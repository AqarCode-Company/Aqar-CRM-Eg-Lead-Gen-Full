'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';

/**
 * Redirects a signed-in visitor into the workspace, and renders the sign-in screen otherwise.
 *
 * The workspace root is '/' in this app, so that is where a session that is already resolved goes;
 * nothing is rendered from the app shell until it does.
 */
export function LoginGate() {
  const { authReady, user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (authReady && user) {
      router.replace('/');
    }
  }, [authReady, user, router]);

  if (!authReady || user) return <LoadingState rows={6} />;
  return <LoginScreen />;
}
