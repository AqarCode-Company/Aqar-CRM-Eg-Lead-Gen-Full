'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { LoadingState } from '@aqar/ui/primitives';
import { StyleGuideView } from '../../../features/style/StyleGuideView';

/**
 * The internal reference the legacy app served at `/style`. It keeps that path, sits behind the
 * session like every other screen, and is not in the navigation: it is for developers and design.
 */
export function StyleGuideGate() {
  const { authReady, user } = useAuth();
  const gate = resolveSessionGate({ authReady, user });
  if (gate.state === 'loading') return <LoadingState rows={6} />;
  if (gate.state !== 'ready') return <LoginScreen />;
  return <StyleGuideView />;
}
