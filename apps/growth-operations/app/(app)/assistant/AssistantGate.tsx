'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { AssistantView } from '../../../features/assistant/AssistantView';

/** The legacy shell renders /assistant after sign-in; the gate keeps that contract. */
export function AssistantGate() {
  return (
    <AssistantSession />
  );
}

function AssistantSession() {
  const { authReady, user } = useAuth();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <AssistantView />;
}
