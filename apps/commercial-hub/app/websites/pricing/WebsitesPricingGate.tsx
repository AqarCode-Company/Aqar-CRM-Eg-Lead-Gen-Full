'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { WebsitePricing } from '../../../features/websites/WebsitePricing';

/**
 * The legacy shell passes the workspace timezone into the pricing editor.
 * The tenant context is not wired in this app yet, so the documented workspace
 * default is used for history timestamps until it is.
 */
const WORKSPACE_TIMEZONE = 'Africa/Cairo';

/**
 * The legacy shell renders /websites/pricing after sign-in; access is further
 * restricted server-side to website pricing admins (the view shows the denied state).
 */
export function WebsitesPricingGate() {
  const { authReady, user } = useAuth();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <WebsitePricing timezone={WORKSPACE_TIMEZONE} />;
}
