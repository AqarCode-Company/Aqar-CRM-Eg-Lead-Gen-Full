'use client';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { LoadingState } from '@aqar/ui/primitives';
import { CompetitorDetailView } from '../../../../features/competitors/CompetitorDetailView';

/**
 * The legacy shell renders nothing data-backed until the session is ready, and the
 * sign-in screen instead of a business route when signed out. Back returns to the
 * directory, as the legacy `/competitors` state does.
 */
export function CompetitorDetailGate({ competitorId }: { competitorId: string }) {
  const { authReady, user } = useAuth();
  const router = useRouter();
  const gate = resolveSessionGate({ authReady, user });
  if (gate.state === 'loading') return <LoadingState rows={4} />;
  // Signed out, and the unconfigured state this app never reports: either way the route
  // renders nothing of its own. `!== 'ready'` is what narrows the union, so the code below
  // can read the signed-in principal without a cast.
  if (gate.state !== 'ready') return <LoginScreen />;
  return (
    <CompetitorDetailView
      competitorId={competitorId}
      refreshTick={0}
      onBack={() => router.push('/competitors')}
    />
  );
}
