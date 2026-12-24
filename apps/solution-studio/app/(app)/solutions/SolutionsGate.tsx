'use client';
import { useEffect, useRef, useState } from 'react';
import { redirect } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { SolutionsView } from '../../../features/solutions/SolutionsView';
import { fetchWorkflowTemplates, type WorkflowTemplate } from '../../../features/workflow/workflowService';

/**
 * Session, then data, then the screen - the order every route in this app keeps.
 *
 * The catalogue belongs to one identity, so the state carries the uid it was read for and renders
 * only while that uid is still the signed-in one: a switch to another account cannot leave the
 * previous account's templates on screen while the new read is in flight.
 */
export function SolutionsGate() {
  const { authReady, authConfigured, user } = useAuth();
  const { locale, t } = useI18n();
  const uid = user?.uid ?? null;
  const [templates, setTemplates] = useState<{ uid: string; data: WorkflowTemplate[] } | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  // The identity the screen is showing right now, readable from inside a promise that resolves
  // later. A ref rather than state, because the check has to see the current value immediately.
  const currentUid = useRef<string | null>(uid);
  currentUid.current = uid;

  useEffect(() => {
    // Drop the previous identity's catalogue when the identity changes.
    setTemplates(null);
    setFailure(null);
  }, [uid]);

  useEffect(() => {
    setFailure(null);
    if (!uid) return;
    let cancelled = false;
    void fetchWorkflowTemplates()
      .then((next) => {
        if (!cancelled && currentUid.current === uid) setTemplates({ uid, data: next });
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
    return (
      <section className="crm-foundation">
        <section className="crm-foundation-card">
          <h1 className="crm-foundation-title">{t('authConfig.title')}</h1>
          <p className="crm-foundation-text">{t('authConfig.body')}</p>
        </section>
      </section>
    );
  }
  if (gate.state === 'signed-out') redirect('/login');
  if (failure) {
    return (
      <section className="crm-foundation">
        <ErrorState
          message={formatAppError(failure, locale)}
          onRetry={() => setReload((count) => count + 1)}
          retryLabel={t('common.retry')}
        />
      </section>
    );
  }
  const loaded = templates && templates.uid === uid ? templates.data : null;
  if (!loaded) return <LoadingState rows={6} />;
  return <SolutionsView templates={loaded} locale={locale} />;
}
