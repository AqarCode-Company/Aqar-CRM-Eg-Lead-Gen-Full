'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { LoadingState } from '@aqar/ui/primitives';
import { EvidenceLibraryView } from '../../../features/evidence/EvidenceLibraryView';

/**
 * The evidence library's session gate.
 *
 * Same contract as the directory route next door: nothing data-backed renders until the session is
 * ready, the sign-in screen instead of a business route when signed out. The library reads only the
 * signed-in workspace's rows, so there is nothing to show before there is a principal.
 */
export function EvidenceGate() {
  const { authReady, user } = useAuth();
  const gate = resolveSessionGate({ authReady, user });
  if (gate.state === 'loading') return <LoadingState rows={4} />;
  if (gate.state !== 'ready') return <LoginScreen />;
  return <EvidenceLibraryView />;
}
