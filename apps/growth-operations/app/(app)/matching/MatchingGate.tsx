'use client';
import { useAuth } from '@aqar/auth';
import { redirect } from 'next/navigation';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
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
  const gate = resolveSessionGate({ authReady, user });
  if (gate.state !== 'ready') {
    // Signed out goes to the sign-in route; the unconfigured state this app never reports
    // shows the loading state rather than a data route. `!== 'ready'` is what narrows the
    // union, so the code below can read the signed-in principal without a cast.
    if (gate.state === 'signed-out') redirect('/sign-in');
    return <LoadingState rows={6} />;
  }
  // Keyed by the account: a direct switch from one signed-in user to another keeps this tree
  // mounted, and an editor left open would carry the first account's draft into the second one's
  // save. A remount on the uid drops the dialog and the draft with it; a same-user refresh keeps
  // the same key and keeps an open draft.
  return <WorkMatchView key={gate.user.uid} timezone={timezone} />;
}
