'use client';
import { useEffect, useRef, useState } from 'react';
import { redirect, useRouter } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { SetupNotice } from '@aqar/ui/workspace';
import { SolutionsView } from '../../../features/solutions/SolutionsView';
import { fetchSolutions, saveSolution, type SolutionSummary } from '../../../features/solutions/solutionService';

/**
 * Session, then the solutions, then the screen.
 *
 * The workspace belongs to one identity, so the state carries the uid it was read for and renders
 * only while that uid is still the signed-in one: a switch to another account cannot leave the
 * previous account's solutions on screen while the new read is in flight.
 *
 * A created solution is not patched into the list here. It is opened at its own route, which reads
 * it back from the database - the same read a colleague following the link performs - and the list
 * is read again when the reader comes back to it.
 */
export function SolutionsGate() {
  const { authReady, authConfigured, user } = useAuth();
  const { locale, t } = useI18n();
  const router = useRouter();
  const uid = user?.uid ?? null;
  const [solutions, setSolutions] = useState<{ uid: string; data: SolutionSummary[] } | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  // The identity the screen is showing right now, readable from inside a promise that resolves
  // later. A ref rather than state, because the check has to see the current value immediately.
  const currentUid = useRef<string | null>(uid);
  currentUid.current = uid;

  useEffect(() => {
    // Drop the previous identity's solutions when the identity changes.
    setSolutions(null);
    setFailure(null);
  }, [uid]);

  useEffect(() => {
    setFailure(null);
    if (!uid) return;
    let cancelled = false;
    void fetchSolutions()
      .then((next) => {
        if (!cancelled && currentUid.current === uid) setSolutions({ uid, data: next });
      })
      .catch((error: unknown) => {
        if (!cancelled && currentUid.current === uid) setFailure(error);
      });
    return () => {
      cancelled = true;
    };
  }, [uid, reload]);

  const gate = resolveSessionGate({ authReady, user, authConfigured });
  if (gate.state === 'loading') return <LoadingState rows={6} />;
  if (gate.state === 'unconfigured') {
    return <SetupNotice title={t('authConfig.title')} body={t('authConfig.body')} />;
  }
  if (gate.state === 'signed-out') redirect('/login');
  if (failure) {
    return (
      <ErrorState
          message={formatAppError(failure, locale)}
          onRetry={() => setReload((count) => count + 1)}
          retryLabel={t('common.retry')}
        />
    );
  }
  const loaded = solutions && solutions.uid === uid ? solutions.data : null;
  if (!loaded) return <LoadingState rows={6} />;

  return (
    <SolutionsView
      solutions={loaded}
      locale={locale}
      onCreate={async (input) => {
        const brief = await saveSolution(input);
        router.push(`/solutions/${brief.id}`);
      }}
    />
  );
}
