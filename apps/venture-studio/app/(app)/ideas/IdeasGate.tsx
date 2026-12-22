'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { IdeasView } from '../../../features/ideas/IdeasView';

/**
 * The legacy shell renders nothing data-backed until the session is ready, and the
 * sign-in screen instead of a business route when signed out. This gate keeps the
 * same contract for the migrated route.
 */
export function IdeasGate() {
  const { authReady, user } = useAuth();
  if (!authReady) return <LoadingState rows={4} />;
  if (!user) return <LoginScreen />;
  return <IdeasView />;
}
