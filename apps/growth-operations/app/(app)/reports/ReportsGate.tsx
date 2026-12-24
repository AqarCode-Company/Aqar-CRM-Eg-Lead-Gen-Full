'use client';
import { useAuth } from '@aqar/auth';
import { redirect } from 'next/navigation';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { LoadingState } from '@aqar/ui/primitives';
import { useWorkspaceTimezone } from '../../../features/workspace/useWorkspaceTimezone';
import { ReportsView } from '../../../features/reports/ReportsView';

/**
 * The legacy shell renders /reports after sign-in. This route keeps the same
 * rule: nothing data-backed before the session is ready, and the sign-in
 * screen instead of a business route when signed out.
 */
export function ReportsGate() {
  return (
    <ReportsSession />
  );
}

function ReportsSession() {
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
  return <ReportsView timezone={timezone} />;
}
