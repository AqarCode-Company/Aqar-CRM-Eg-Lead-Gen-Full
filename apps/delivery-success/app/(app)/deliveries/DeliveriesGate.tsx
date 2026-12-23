'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { DeliveriesView } from '../../../features/deliveries/DeliveriesView';
import {
  DeliveryNotFoundError,
  fetchDeliveryPlaybooks,
  fetchDeliveryRun,
  type WorkflowInstance,
  type WorkflowTemplate,
} from '../../../features/workflow/workflowService';

/** Session, then the playbooks, then the screen - the order every route in this app keeps. */
export function DeliveriesGate() {
  const { authReady, authConfigured, user } = useAuth();
  const { locale, t } = useI18n();
  const [playbooks, setPlaybooks] = useState<WorkflowTemplate[] | null>(null);
  const [run, setRun] = useState<WorkflowInstance | null>(null);
  const [notFoundId, setNotFoundId] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!user) {
      setPlaybooks(null);
      setFailure(null);
      return;
    }
    let cancelled = false;
    setFailure(null);
    void fetchDeliveryPlaybooks()
      .then((next) => {
        if (!cancelled) setPlaybooks(next);
      })
      .catch((error: unknown) => {
        if (!cancelled) setFailure(error);
      });
    return () => {
      cancelled = true;
    };
  }, [user, reload]);

  if (!authReady) return <LoadingState rows={6} />;
  if (!authConfigured) {
    return (
      <main className="crm-foundation">
        <section className="crm-foundation-card">
          <h1 className="crm-foundation-title">{t('authConfig.title')}</h1>
          <p className="crm-foundation-text">{t('authConfig.body')}</p>
        </section>
      </main>
    );
  }
  if (!user) return <LoginScreen />;
  if (failure) {
    return (
      <main className="crm-foundation">
        <ErrorState
          message={formatAppError(failure, locale)}
          onRetry={() => setReload((count) => count + 1)}
          retryLabel={t('common.retry')}
        />
      </main>
    );
  }
  if (!playbooks) return <LoadingState rows={6} />;

  return (
    <DeliveriesView
      playbooks={playbooks}
      run={run}
      notFoundId={notFoundId}
      locale={locale}
      onOpenRun={(instanceId) => {
        setNotFoundId(null);
        setRun(null);
        void fetchDeliveryRun(instanceId)
          .then((next) => setRun(next))
          .catch((error: unknown) => {
            // A wrong id is a normal answer, not a page-level failure: it is said next to the form.
            if (error instanceof DeliveryNotFoundError) setNotFoundId(error.message.match(/"([^"]+)"/)?.[1] ?? instanceId);
            else setFailure(error);
          });
      }}
    />
  );
}
