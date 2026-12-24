'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { LoadingState } from '@aqar/ui/primitives';
import { IdeaDetailView } from '../../../../features/ideas/IdeaDetailView';

/**
 * The same session contract as the ideas list: nothing data-backed renders before the session is
 * ready, and a signed-out visitor gets the sign-in screen instead of a record.
 */
export function IdeaDetailGate({ ideaId }: { ideaId: string }) {
  const { authReady, user } = useAuth();
  const gate = resolveSessionGate({ authReady, user });
  if (gate.state === 'loading') return <LoadingState rows={6} />;
  if (gate.state !== 'ready') return <LoginScreen />;
  return <IdeaDetailView ideaId={ideaId} />;
}
