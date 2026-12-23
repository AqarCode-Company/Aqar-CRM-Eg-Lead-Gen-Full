'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { SolutionsView } from '../../../features/solutions/SolutionsView';
import { fetchWorkflowTemplates, type WorkflowTemplate } from '../../../features/workflow/workflowService';

/** Session, then data, then the screen - the order every route in this app keeps. */
export function SolutionsGate() {
  const { authReady, authConfigured, user } = useAuth();
  const { locale, t } = useI18n();
  const [templates, setTemplates] = useState<WorkflowTemplate[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!user) {
      setTemplates(null);
      setFailure(null);
      return;
    }
    let cancelled = false;
    setFailure(null);
    void fetchWorkflowTemplates()
      .then((next) => {
        if (!cancelled) setTemplates(next);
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
  if (!templates) return <LoadingState rows={6} />;
  return <SolutionsView templates={templates} locale={locale} />;
}
