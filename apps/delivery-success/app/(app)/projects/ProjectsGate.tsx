'use client';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@aqar/auth';
import { LoginScreen } from '@aqar/auth/login-screen';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { ProjectsView } from '../../../features/projects/ProjectsView';
import {
  addDeliverable,
  addMilestone,
  fetchProject,
  fetchProjects,
  saveProject,
  type DeliveryProject,
  type ProjectDetail,
} from '../../../features/projects/projectService';

/**
 * Session, then the projects, then the screen.
 *
 * Every write goes through the API and is followed by a re-read rather than a local mutation: what
 * the screen shows is what the database holds, which is what the journey test reads back.
 */
export function ProjectsGate() {
  const { authReady, authConfigured, user } = useAuth();
  const { locale, t } = useI18n();
  const [projects, setProjects] = useState<DeliveryProject[] | null>(null);
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!user) {
      setProjects(null);
      setDetail(null);
      setFailure(null);
      return;
    }
    let cancelled = false;
    setFailure(null);
    void fetchProjects()
      .then((next) => {
        if (!cancelled) setProjects(next);
      })
      .catch((error: unknown) => {
        if (!cancelled) setFailure(error);
      });
    return () => {
      cancelled = true;
    };
  }, [user, reload]);

  const open = useCallback(async (id: string) => {
    setDetail(await fetchProject(id));
  }, []);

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
  if (!projects) return <LoadingState rows={6} />;

  return (
    <ProjectsView
      projects={projects}
      detail={detail}
      locale={locale}
      onOpenProject={(id) => {
        void open(id).catch(setFailure);
      }}
      onCreateProject={(input) => {
        void saveProject(input)
          .then(async (project) => {
            setReload((count) => count + 1);
            await open(project.id);
          })
          .catch(setFailure);
      }}
      onAddMilestone={(input) => {
        if (!detail) return;
        void addMilestone({ ...input, projectId: detail.project.id })
          .then(() => open(detail.project.id))
          .catch(setFailure);
      }}
      onAddDeliverable={(input) => {
        if (!detail) return;
        void addDeliverable({ ...input, projectId: detail.project.id })
          .then(() => open(detail.project.id))
          .catch(setFailure);
      }}
    />
  );
}
