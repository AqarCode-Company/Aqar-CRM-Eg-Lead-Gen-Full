'use client';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { LoadingState } from '@aqar/ui/primitives';
import { CompetitorsView } from '../../../features/competitors/CompetitorsView';
import { useDataRefresh } from './DataRefresh';

/**
 * Nothing data-backed before the session is ready, and the sign-in screen instead of a business
 * route when signed out.
 */
export function CompetitorsGate() {
  const { authReady, user } = useAuth();
  const router = useRouter();
  const { refreshTick } = useDataRefresh();
  const gate = resolveSessionGate({ authReady, user });
  if (gate.state === 'loading') return <LoadingState rows={4} />;
  // Signed out, and the unconfigured state this app never reports: either way the route
  // renders nothing of its own. `!== 'ready'` is what narrows the union, so the code below
  // can read the signed-in principal without a cast.
  if (gate.state !== 'ready') return <LoginScreen />;
  return (
    <CompetitorsView
      refreshTick={refreshTick}
      onOpenScreen={(path) => router.push(path)}
      onOpenCompetitor={(competitorId) => router.push(`/competitors/${encodeURIComponent(competitorId)}`)}
    />
  );
}
