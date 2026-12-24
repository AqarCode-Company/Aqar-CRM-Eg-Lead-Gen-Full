'use client';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { redirect } from 'next/navigation';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { fetchReferenceData } from '../../../features/crm/crmService';
import { ensureWorkspaceAndSeed } from '../../../features/crm/seedService';
import type { ReferenceDataBundle, Workspace } from '../../../features/crm/types';
import { SettingsView } from '../../../features/settings/SettingsView';

/**
 * The legacy shell renders /settings after sign-in with the workspace record and
 * its reference data already loaded. This gate keeps that order: session,
 * workspace + reference data, then the view.
 */
export function SettingsGate() {
  return (
    <SettingsSession />
  );
}

function SettingsSession() {
  const { authReady, user } = useAuth();
  const { t, locale } = useI18n();
  const [loaded, setLoaded] = useState<{ uid: string; workspace: Workspace; refs: ReferenceDataBundle } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const workspaceSeqRef = useRef(0);
  const latestWorkspaceRef = useRef<Workspace | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const seqAtStart = workspaceSeqRef.current;
    setError(null);
    void (async () => {
      try {
        // Seeding has to finish first: a new workspace read before its seed commits returns an
        // empty reference bundle, and the screen then shows no sectors, countries or stages.
        const ws = await ensureWorkspaceAndSeed(user.uid, user.email ?? '', user.displayName ?? '');
        const nextRefs = await fetchReferenceData(user.uid);
        if (cancelled) return;
        const resolvedWorkspace =
          workspaceSeqRef.current !== seqAtStart && latestWorkspaceRef.current?.ownerId === user.uid
            ? latestWorkspaceRef.current
            : ws;
        setLoaded({ uid: user.uid, workspace: resolvedWorkspace, refs: nextRefs });
      } catch (err) {
        if (!cancelled) setError(formatAppError(err, locale));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, reload, locale]);

  const gate = resolveSessionGate({ authReady, user });
  if (gate.state !== 'ready') {
    // Signed out goes to the sign-in route; the unconfigured state this app never reports
    // shows the loading state rather than a data route. `!== 'ready'` is what narrows the
    // union, so the code below can read the signed-in principal without a cast.
    if (gate.state === 'signed-out') redirect('/sign-in');
    return <LoadingState rows={6} />;
  }
  if (!loaded || loaded.uid !== gate.user.uid) {
    return error
      ? <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} retryLabel={t('common.retry')} />
      : <LoadingState rows={6} />;
  }
  return (
    <>
      {error && <ErrorState message={error} onRetry={() => setReload((n) => n + 1)} retryLabel={t('common.retry')} />}
      <SettingsView
      workspace={loaded.workspace}
      refs={loaded.refs}
      onWorkspaceUpdated={async (nextWorkspace) => {
        workspaceSeqRef.current += 1;
        latestWorkspaceRef.current = nextWorkspace;
        setLoaded((current) => current ? { ...current, workspace: nextWorkspace } : current);
        window.dispatchEvent(new CustomEvent('aqar:workspace-updated', { detail: nextWorkspace }));
      }}
      onRefsChanged={async () => { setReload((n) => n + 1); }}
      />
    </>
  );
}
