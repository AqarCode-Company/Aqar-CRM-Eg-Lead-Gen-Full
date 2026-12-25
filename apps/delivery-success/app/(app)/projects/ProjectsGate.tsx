'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { redirect } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { ProjectsView } from '../../../features/projects/ProjectsView';
import {
  addDeliverable,
  addMilestone,
  fetchProject,
  fetchProjects,
  linkProject,
  saveProject,
  type DeliveryProject,
  type ProjectDetail,
} from '../../../features/projects/projectService';

/**
 * Session, then the projects, then the screen.
 *
 * Every write goes through the API and is followed by a re-read rather than a local mutation: what
 * the screen shows is what the database holds, which is what the journey test reads back.
 *
 * Everything loaded here belongs to one identity. The state carries the uid it was read for and the
 * screen renders it only while that uid is still the signed-in one, so a sign-out or a switch to
 * another account cannot show the previous account's projects for even one frame. A detail request
 * that was already in flight is dropped when it lands under a different identity, rather than
 * rendered into the new session.
 */
export function ProjectsGate() {
  const { authReady, authConfigured, user } = useAuth();
  const { locale, t } = useI18n();
  const uid = user?.uid ?? null;
  const [projects, setProjects] = useState<{ uid: string; data: DeliveryProject[] } | null>(null);
  const [detail, setDetail] = useState<{ uid: string; data: ProjectDetail } | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  // The identity the screen is showing right now, readable from inside a promise that resolves
  // later. A ref rather than state, because the check has to see the current value immediately.
  const currentUid = useRef<string | null>(uid);
  currentUid.current = uid;

  useEffect(() => {
    // Drop the previous identity's data when the identity changes.
    setProjects(null);
    setDetail(null);
    setFailure(null);
  }, [uid]);

  useEffect(() => {
    // A list refresh after creating a project must keep the newly opened detail.
    setFailure(null);
    if (!uid) return;
    let cancelled = false;
    void fetchProjects()
      .then((next) => {
        if (!cancelled && currentUid.current === uid) setProjects({ uid, data: next });
      })
      .catch((error: unknown) => {
        if (!cancelled && currentUid.current === uid) setFailure(error);
      });
    return () => {
      cancelled = true;
    };
  }, [uid, reload]);

  const open = useCallback(async (id: string, forUid: string) => {
    const next = await fetchProject(id);
    // A response that arrives after the session changed is not this session's to render.
    if (currentUid.current !== forUid) return;
    setDetail({ uid: forUid, data: next });
  }, []);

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
  const loaded = projects && projects.uid === uid ? projects.data : null;
  if (!loaded) return <LoadingState rows={6} />;

  return (
    <ProjectsView
      projects={loaded}
      detail={detail && detail.uid === uid ? detail.data : null}
      locale={locale}
      onOpenProject={(id) => {
        if (!uid) return;
        void open(id, uid).catch(setFailure);
      }}
      onCreateProject={(input) => {
        void saveProject(input)
          .then(async (project) => {
            setReload((count) => count + 1);
            if (uid) await open(project.id, uid);
          })
          .catch(setFailure);
      }}
      onLinkProject={async (links) => {
        const openProjectId = detail && detail.uid === uid ? detail.data.project.id : null;
        if (!openProjectId || !uid) return;
        await linkProject({ id: openProjectId, ...links });
        await open(openProjectId, uid);
      }}
      onAddMilestone={(input) => {
        const openProjectId = detail && detail.uid === uid ? detail.data.project.id : null;
        if (!openProjectId || !uid) return;
        void addMilestone({ ...input, projectId: openProjectId })
          .then(() => open(openProjectId, uid))
          .catch(setFailure);
      }}
      onAddDeliverable={(input) => {
        const openProjectId = detail && detail.uid === uid ? detail.data.project.id : null;
        if (!openProjectId || !uid) return;
        void addDeliverable({ ...input, projectId: openProjectId })
          .then(() => open(openProjectId, uid))
          .catch(setFailure);
      }}
    />
  );
}
