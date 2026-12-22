'use client';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { LoadingState } from '@aqar/ui/primitives';
import { Providers } from '../providers';
import { JobsView } from '../../features/jobs/JobsView';

/** The legacy shell renders /jobs after sign-in; the gate keeps that contract. */
export function JobsGate() {
  return (
    <Providers>
      <JobsSession />
    </Providers>
  );
}

function JobsSession() {
  const { authReady, user } = useAuth();
  if (!authReady) return <LoadingState rows={6} />;
  if (!user) return <LoginScreen />;
  return <JobsView />;
}
