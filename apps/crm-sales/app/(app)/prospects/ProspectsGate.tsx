'use client';
import { useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { useWorkspaceTimezone } from '../../../features/crm/useWorkspaceTimezone';
import { ProspectsView } from '../../../features/prospects/ProspectsView';

/**
 * The legacy shell renders /prospects after sign-in. This route keeps the same rule:
 * nothing data-backed before the session is ready, and the sign-in screen instead of a
 * business route when signed out. Providers stay scoped to this route so the existing
 * login and legal pages keep their own wiring.
 */
export function ProspectsGate() {
  return <ProspectsSession />;
}

function ProspectsSession() {
  const { authReady, user } = useAuth();
  const router = useRouter();
  const { timezone, error, retry } = useWorkspaceTimezone(user?.uid);
  const gate = resolveSessionGate({ authReady, user });
  if (gate.state === 'loading') return <LoadingState rows={6} />;
  // Signed out, and the unconfigured state this app never reports: either way the route
  // renders nothing of its own. `!== 'ready'` is what narrows the union, so the code below
  // can read the signed-in principal without a cast.
  if (gate.state !== 'ready') return <LoginScreen />;
  if (error) return <ErrorState message={error} onRetry={retry} />;
  if (!timezone) return <LoadingState rows={6} />;
  return (
    <ProspectsView
      timezone={timezone}
      onSelectCompany={(companyId) => router.push(`/companies/${encodeURIComponent(companyId)}`)}
    />
  );
}
