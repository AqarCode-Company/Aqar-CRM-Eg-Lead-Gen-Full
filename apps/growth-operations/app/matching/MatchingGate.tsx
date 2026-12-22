'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { useWorkspaceTimezone } from '../../features/workspace/useWorkspaceTimezone';
import { Providers } from '../providers';
import { WorkMatchView } from '../../features/matching/WorkMatchView';

/** The legacy shell renders /matching after sign-in; the gate keeps that contract. */
export function MatchingGate() {
  return (
    <Providers>
      <MatchingSession />
    </Providers>
  );
}

function MatchingSession() {
  const { authReady, user } = useAuth();
  const timezone = useWorkspaceTimezone();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <WorkMatchView timezone={timezone} />;
}
