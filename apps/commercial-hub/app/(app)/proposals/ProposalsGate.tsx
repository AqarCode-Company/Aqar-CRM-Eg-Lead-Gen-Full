'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { ProposalsView } from '../../../features/proposals/ProposalsView';

/** Nothing data-backed before the session is ready; the sign-in screen instead of a shell. */
export function ProposalsGate() {
  const { authReady, user } = useAuth();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <ProposalsView />;
}
