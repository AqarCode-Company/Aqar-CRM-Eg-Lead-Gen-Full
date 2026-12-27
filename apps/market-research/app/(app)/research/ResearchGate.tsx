'use client';
import type { ReactNode } from 'react';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { LoadingState } from '@aqar/ui/primitives';
import { ResearchProjectView } from '../../../features/research/ResearchProjectView';
import { ResearchReportView } from '../../../features/research/ResearchReportView';
import { ResearchView } from '../../../features/research/ResearchView';

/** Nothing of the workspace renders until the session is ready, and the sign-in screen when signed out. */
function Gate({ children }: { children: ReactNode }) {
  const { authReady, user } = useAuth();
  const gate = resolveSessionGate({ authReady, user });
  if (gate.state === 'loading') return <LoadingState rows={4} />;
  if (gate.state !== 'ready') return <LoginScreen />;
  return children;
}

export function ResearchGate() {
  return (
    <Gate>
      <ResearchView />
    </Gate>
  );
}

export function ResearchProjectGate({ projectId }: { projectId: string }) {
  return (
    <Gate>
      <ResearchProjectView projectId={projectId} />
    </Gate>
  );
}

export function ResearchReportGate({ projectId }: { projectId: string }) {
  return (
    <Gate>
      <ResearchReportView projectId={projectId} />
    </Gate>
  );
}
