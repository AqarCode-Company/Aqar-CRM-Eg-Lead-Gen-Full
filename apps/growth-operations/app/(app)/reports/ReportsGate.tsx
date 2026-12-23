'use client';
import { useAuth } from '@aqar/auth';
import { redirect } from 'next/navigation';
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
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) redirect('/sign-in');
  return <ReportsView timezone={timezone} />;
}
