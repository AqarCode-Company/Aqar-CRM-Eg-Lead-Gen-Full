'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { Providers } from '../providers';
import { SocialView } from '../../features/social/SocialView';

/** The legacy shell renders /social after sign-in; the gate keeps that contract. */
export function SocialGate() {
  return (
    <Providers>
      <SocialSession />
    </Providers>
  );
}

function SocialSession() {
  const { authReady, user } = useAuth();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <SocialView />;
}
