'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { Providers } from '../providers';
import { ProspectsView } from '../../features/prospects/ProspectsView';

/**
 * The legacy shell renders /prospects after sign-in. This route keeps the same rule:
 * nothing data-backed before the session is ready, and the sign-in screen instead of a
 * business route when signed out. Providers stay scoped to this route so the existing
 * login and legal pages keep their own wiring.
 */
export function ProspectsGate() {
  return (
    <Providers>
      <ProspectsSession />
    </Providers>
  );
}

function ProspectsSession() {
  const { authReady, user } = useAuth();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <ProspectsView />;
}
