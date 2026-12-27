'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { redirect } from 'next/navigation';
import { useAuth } from '@aqar/auth';
import { useI18n, type Locale } from '@aqar/i18n';
import { resolveSessionGate } from '@aqar/permissions/session-gate';
import { formatAppError } from '@aqar/shared-utils';
import { ErrorState, LoadingState } from '@aqar/ui/primitives';
import { useScope } from '@aqar/ui/shell/scope';
import { SetupNotice } from '@aqar/ui/workspace';
import { ProjectDetailView } from '../../../features/projects/ProjectDetailView';
import { ProjectsView } from '../../../features/projects/ProjectsView';
import {
  addDeliverable,
  addMilestone,
  fetchProject,
  fetchProjects,
  linkProject,
  saveProject,
  updateDeliverable,
  updateMilestone,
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
/** The two hand-over refusals, in the reader's language; anything else goes through the shared words. */
function describeRefusal(error: unknown, locale: Locale): string {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
  if (code === 'project_exists') {
    return locale === 'ar' ? 'الفرصة دي ليها مشروع تسليم بالفعل.' : 'This opportunity already has a delivery project.';
  }
  if (code === 'opportunity_not_won') {
    return locale === 'ar' ? 'لازم الفرصة تكون مكسوبة قبل ما التسليم يبدأ.' : 'The opportunity has to be won before delivery starts.';
  }
  return formatAppError(error, locale);
}

export function ProjectsGate() {
  const { authReady, authConfigured, user } = useAuth();
  const { locale, t } = useI18n();
  const uid = user?.uid ?? null;
  const [projects, setProjects] = useState<{ uid: string; data: DeliveryProject[] } | null>(null);
  const [detail, setDetail] = useState<{ uid: string; data: ProjectDetail } | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const scope = useScope();
  // The identity the screen is showing right now, readable from inside a promise that resolves
  // later. A ref rather than state, because the check has to see the current value immediately.
  const currentUid = useRef<string | null>(uid);
  currentUid.current = uid;

  useEffect(() => {
    // Drop the previous identity's data when the identity changes.
    setProjects(null);
    setDetail(null);
    setFailure(null);
    setActionError(null);
  }, [uid]);

  useEffect(() => {
    // A list refresh after creating a project must keep the newly opened detail.
    setFailure(null);
    if (!uid) return;
    let cancelled = false;
    void fetchProjects({ market: scope.market, place: scope.place })
      .then((next) => {
        if (!cancelled && currentUid.current === uid) setProjects({ uid, data: next });
      })
      .catch((error: unknown) => {
        if (!cancelled && currentUid.current === uid) setFailure(error);
      });
    return () => {
      cancelled = true;
    };
  }, [uid, reload, scope.market, scope.place]);

  const open = useCallback(async (id: string, forUid: string) => {
    const next = await fetchProject(id);
    // A response that arrives after the session changed is not this session's to render.
    if (currentUid.current !== forUid) return;
    setDetail({ uid: forUid, data: next });
  }, []);

  // A project's name elsewhere links here with ?project=<id>, which opens that project once the list
  // is in. The read is the API's, so an id from another workspace opens nothing.
  const linked = useRef(false);
  useEffect(() => {
    if (linked.current || !uid || !projects || projects.uid !== uid || typeof window === 'undefined') return;
    linked.current = true;
    const id = new URLSearchParams(window.location.search).get('project');
    if (id) void open(id, uid).catch(() => undefined);
  }, [uid, projects, open]);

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
  const loaded = projects && projects.uid === uid ? projects.data : null;
  if (!loaded) return <LoadingState rows={6} />;

  // A refused write says so above the forms and leaves them as they are. Replacing the screen with an
  // error page, which is right when the read failed, threw away what the reader had typed.
  const attempt = async (work: (forUid: string) => Promise<void>): Promise<boolean> => {
    if (!uid) return false;
    setActionError(null);
    try {
      await work(uid);
      return true;
    } catch (error) {
      if (currentUid.current === uid) setActionError(describeRefusal(error, locale));
      return false;
    }
  };
  // A refused create is the dialog's to show, beside the fields that sent it.
  const create = async (input: { name?: string; clientName?: string; opportunityId?: string }) => {
    if (!uid) return;
    try {
      const project = await saveProject(input);
      setReload((count) => count + 1);
      await open(project.id, uid);
    } catch (error) {
      throw new Error(describeRefusal(error, locale));
    }
  };
  const write = (save: (projectId: string) => Promise<unknown>, refreshList = false) =>
    attempt(async (forUid) => {
      const projectId = detail && detail.uid === forUid ? detail.data.project.id : null;
      if (!projectId) throw new Error('No project is open.');
      await save(projectId);
      if (refreshList) setReload((count) => count + 1);
      await open(projectId, forUid);
    });

  const opened = detail && detail.uid === uid ? detail.data : null;
  if (opened) {
    return (
      <ProjectDetailView
        // Drafts and pickers belong to one project, so another project starts from its own values.
        key={opened.project.id}
        detail={opened}
        locale={locale}
        actionError={actionError}
        onBack={() => {
          setActionError(null);
          setDetail(null);
        }}
        onLinkProject={async (links) => {
          if (!uid) return;
          await linkProject({ id: opened.project.id, ...links });
          await open(opened.project.id, uid);
        }}
        onSaveProject={(patch) => write((projectId) => saveProject({ ...patch, id: projectId }), true)}
        onMilestoneStatus={(id, status) => write((projectId) => updateMilestone({ projectId, id, status }))}
        onDeliverableStatus={(id, status) => write((projectId) => updateDeliverable({ projectId, id, status }))}
        onAddMilestone={(input) => write((projectId) => addMilestone({ ...input, projectId }))}
        onAddDeliverable={(input) => write((projectId) => addDeliverable({ ...input, projectId }))}
      />
    );
  }

  return (
    <ProjectsView
      projects={loaded}
      locale={locale}
      onOpenProject={(id) => {
        if (!uid) return;
        void open(id, uid).catch(setFailure);
      }}
      onCreateProject={create}
    />
  );
}
