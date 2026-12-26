'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { LoadingState } from '@aqar/ui/primitives';
import { WebsitePricing } from '../../../../features/websites/WebsitePricing';
import { useWorkspaceTimezone } from '../../../../features/workspace/useWorkspaceTimezone';

/**
 * The legacy shell renders /websites/pricing after sign-in; access is further
 * restricted server-side to website pricing admins (the view shows the denied state).
 * It passes the workspace timezone into the pricing editor, so pricing history renders
 * in the workspace's own calendar.
 */
export function WebsitesPricingGate() {
  const { authReady, user } = useAuth();
  const timezone = useWorkspaceTimezone(user?.uid);

  const gate = resolveSessionGate({ authReady, user });
  if (gate.state === 'loading') return <LoadingState rows={6} />;
  // Signed out, and the unconfigured state this app never reports: either way the route
  // renders nothing of its own.
  if (gate.state !== 'ready') return <LoginScreen />;
  if (!timezone) return <LoadingState rows={6} />;
  return <WebsitePricing timezone={timezone} />;
}
