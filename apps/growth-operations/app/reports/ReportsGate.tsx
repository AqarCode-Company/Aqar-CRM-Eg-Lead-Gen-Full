'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { useWorkspaceTimezone } from '../../features/workspace/useWorkspaceTimezone';
import { Providers } from '../providers';
import { ReportsView } from '../../features/reports/ReportsView';

/**
 * The legacy shell renders /reports after sign-in. This route keeps the same
 * rule: nothing data-backed before the session is ready, and the sign-in
 * screen instead of a business route when signed out.
 */
export function ReportsGate() {
  return (
    <Providers>
      <ReportsSession />
    </Providers>
  );
}

function ReportsSession() {
  const { authReady, user } = useAuth();
  const timezone = useWorkspaceTimezone();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <ReportsView timezone={timezone} />;
}
