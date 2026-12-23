'use client';
import { useAuth } from '@aqar/auth';
import { redirect } from 'next/navigation';
import { LoadingState } from '@aqar/ui/primitives';
import { useWorkspaceTimezone } from '../../../features/workspace/useWorkspaceTimezone';
import { WorkMatchView } from '../../../features/matching/WorkMatchView';

/** The legacy shell renders /matching after sign-in; the gate keeps that contract. */
export function MatchingGate() {
  return (
    <MatchingSession />
  );
}

function MatchingSession() {
  const { authReady, user } = useAuth();
  const timezone = useWorkspaceTimezone();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) redirect('/sign-in');
  return <WorkMatchView timezone={timezone} />;
}
