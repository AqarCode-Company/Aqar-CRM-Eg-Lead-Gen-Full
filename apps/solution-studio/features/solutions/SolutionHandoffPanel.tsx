'use client';
import { useEffect, useRef, useState } from 'react';
import { callApi } from '@aqar/api-client';
import type { Locale } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { Alert } from '@aqar/ui/layout';
import { Button, FormField, SearchInput, Select } from '@aqar/ui/primitives';
import { SectionCard } from '@aqar/ui/workspace';

type Proposal = { id: string; reference: string | null; clientName: string; status: string };
type Project = { id: string; name: string };
type ProjectCursor = { updatedAt: string; id: string };
type Blueprint = { id: string; handoffProjectId: string | null };
type Provenance = { producedProposalId: string | null; proposal: Proposal | null };

const COPY = {
  en: {
    title: 'Solution handoffs', proposal: 'Commercial proposal', project: 'Delivery project',
    choose: 'Choose a record', linkProposal: 'Link proposal', clear: 'Clear proposal link',
    handoff: 'Hand off to project', noBlueprint: 'Create a blueprint before handing off.',
    retry: 'Retry', empty: 'No records available.', current: 'Current link',
    loading: 'Loading…', unavailable: 'Project unavailable', search: 'Search projects or companies',
    loadingProjects: 'Searching delivery projects…', noProjects: 'No delivery projects are available.',
    noProjectMatches: 'No delivery projects match this search.', loadMore: 'Load more projects',
    loadingMore: 'Loading more projects…',
  },
  ar: {
    title: 'روابط الحل', proposal: 'العرض التجاري', project: 'مشروع التسليم',
    choose: 'اختر سجلًا', linkProposal: 'ربط العرض', clear: 'إزالة رابط العرض',
    handoff: 'تسليم للمشروع', noBlueprint: 'أنشئ مخطط التسليم أولًا.',
    retry: 'إعادة المحاولة', empty: 'لا توجد سجلات متاحة.', current: 'الرابط الحالي',
    loading: 'بيحمّل…', unavailable: 'المشروع غير متاح', search: 'ابحث عن مشروع أو شركة',
    loadingProjects: 'بيتم البحث في مشاريع التسليم…', noProjects: 'مفيش مشاريع تسليم متاحة.',
    noProjectMatches: 'مفيش مشاريع تسليم مطابقة للبحث.', loadMore: 'تحميل مشاريع أكتر',
    loadingMore: 'بيحمّل مشاريع أكتر…',
  },
} as const;

export function SolutionHandoffPanel({ briefId, locale }: { briefId: string; locale: Locale }) {
  const copy = COPY[locale];
  const [data, setData] = useState<{
    provenance: Provenance; proposals: Proposal[]; blueprint: Blueprint | null;
  } | null>(null);
  const [proposalId, setProposalId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [projectSearch, setProjectSearch] = useState('');
  const [projectResults, setProjectResults] = useState<Project[]>([]);
  const [nextCursor, setNextCursor] = useState<ProjectCursor | null>(null);
  const [projectLoading, setProjectLoading] = useState(false);
  const [projectLoadingMore, setProjectLoadingMore] = useState(false);
  const [projectError, setProjectError] = useState<string | null>(null);
  const [linkedProjectError, setLinkedProjectError] = useState<string | null>(null);
  const [projectRetry, setProjectRetry] = useState(0);
  const pageGeneration = useRef(0);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setData(null);
    setError(null);
    setProposalId('');
    setProjectId('');
    setSelectedProject(null);
    void Promise.all([
      callApi<{ provenance: Provenance }>('solution-brief-provenance', { briefId }),
      callApi<{ proposals: Proposal[] }>('commercial-proposals', { limit: 100 }),
      callApi<{ blueprint: Blueprint | null }>('solution-blueprint-get', { briefId }),
    ]).then(([p, list, plan]) => {
      if (!active) return;
      setData({ provenance: p.provenance, proposals: list.proposals ?? [], blueprint: plan.blueprint });
      setProposalId(p.provenance.producedProposalId ?? '');
      setProjectId(plan.blueprint?.handoffProjectId ?? '');
    }).catch((err: unknown) => {
      if (active) setError(formatAppError(err, locale));
    });
    return () => { active = false; };
  }, [briefId, locale, revision]);

  useEffect(() => {
    if (!data) return;
    let active = true;
    const generation = ++pageGeneration.current;
    setProjectResults([]);
    setNextCursor(null);
    setProjectError(null);
    setProjectLoadingMore(false);
    setProjectLoading(true);
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const page = await callApi<{ projects?: Project[]; nextCursor?: ProjectCursor | null }>('delivery-projects-page', {
            search: projectSearch.trim(), limit: 20,
          });
          if (!active) return;
          const projects = page.projects ?? [];
          setProjectResults(projects);
          setNextCursor(page.nextCursor ?? null);
        } catch (err) {
          if (active) setProjectError(formatAppError(err, locale));
        } finally {
          if (active) setProjectLoading(false);
        }
      })();
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
      if (pageGeneration.current === generation) pageGeneration.current += 1;
    };
  }, [briefId, data, locale, projectRetry, projectSearch, revision]);

  useEffect(() => {
    const linkedId = data?.blueprint?.handoffProjectId;
    if (!linkedId) return;
    let active = true;
    setLinkedProjectError(null);
    void callApi<{ project: Project }>('delivery-project-get', { id: linkedId }).then(
      ({ project }) => { if (active) setSelectedProject((current) => current && current.id !== linkedId ? current : project); },
      (err: unknown) => { if (active) setLinkedProjectError(formatAppError(err, locale)); },
    );
    return () => { active = false; };
  }, [data?.blueprint?.handoffProjectId, locale, projectRetry]);

  const loadMoreProjects = async () => {
    if (!nextCursor || projectLoadingMore) return;
    const generation = pageGeneration.current;
    setProjectLoadingMore(true);
    setProjectError(null);
    try {
      const page = await callApi<{ projects?: Project[]; nextCursor?: ProjectCursor | null }>('delivery-projects-page', {
        search: projectSearch.trim(), limit: 20, cursor: nextCursor,
      });
      if (generation !== pageGeneration.current) return;
      setProjectResults((current) => {
        const existing = new Set(current.map((project) => project.id));
        return [...current, ...(page.projects ?? []).filter((project) => !existing.has(project.id))];
      });
      setNextCursor(page.nextCursor ?? null);
    } catch (err) {
      if (generation === pageGeneration.current) setProjectError(formatAppError(err, locale));
    } finally {
      if (generation === pageGeneration.current) setProjectLoadingMore(false);
    }
  };

  const write = async (action: 'solution-brief-link-proposal' | 'solution-blueprint-save', payload: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await callApi(action, payload);
      setRevision((value) => value + 1);
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setBusy(false);
    }
  };

  const linkedProposal = data?.provenance.proposal;
  const proposals = data && linkedProposal && !data.proposals.some((item) => item.id === linkedProposal.id)
    ? [linkedProposal, ...data.proposals] : (data?.proposals ?? []);
  const projectOptions = [
    ...(selectedProject && !projectResults.some((item) => item.id === selectedProject.id) ? [selectedProject] : []),
    ...projectResults,
  ];
  const unresolvedProjectId = data?.blueprint?.handoffProjectId && !projectOptions.some((item) => item.id === data.blueprint?.handoffProjectId)
    ? data.blueprint.handoffProjectId : null;
  const projects = unresolvedProjectId && !selectedProject
    ? [{ id: unresolvedProjectId, name: linkedProjectError ? copy.unavailable : copy.loading }, ...projectOptions]
    : projectOptions;

  return (
    <SectionCard title={copy.title}>
      {error && <Alert tone="error">{error}</Alert>}
      {!data && error && <Button variant="secondary" onClick={() => setRevision((value) => value + 1)}>{copy.retry}</Button>}
      {data && <>
        {linkedProposal && <p dir="auto">{copy.current} · {linkedProposal.reference ?? linkedProposal.clientName}</p>}
        <FormField label={copy.proposal}>
          <Select aria-label={copy.proposal} value={proposalId} onChange={(event) => setProposalId(event.target.value)}>
            <option value="">{copy.choose}</option>
            {proposals.map((item) => <option key={item.id} value={item.id}>{item.reference ?? item.clientName} · {item.status}</option>)}
          </Select>
        </FormField>
        {!proposals.length && <p>{copy.empty}</p>}
        <div className="crm-row" data-space="tight">
          <Button variant="secondary" disabled={busy || !proposalId || proposalId === data.provenance.producedProposalId}
            onClick={() => void write('solution-brief-link-proposal', { briefId, proposalId })}>{copy.linkProposal}</Button>
          {linkedProposal && <Button variant="secondary" disabled={busy}
            onClick={() => void write('solution-brief-link-proposal', { briefId, proposalId: '' })}>{copy.clear}</Button>}
        </div>
        {!data.blueprint ? <p>{copy.noBlueprint}</p> : <>
          <FormField label={copy.search}>
            <SearchInput value={projectSearch} onChange={setProjectSearch} placeholder={copy.search} />
          </FormField>
          {projectLoading && <p role="status" aria-live="polite">{copy.loadingProjects}</p>}
          {projectError && <><Alert tone="error">{projectError}</Alert>
            <Button variant="secondary" onClick={() => setProjectRetry((value) => value + 1)}>{copy.retry}</Button></>}
          {linkedProjectError && <><Alert tone="error">{linkedProjectError}</Alert>
            <Button variant="secondary" onClick={() => setProjectRetry((value) => value + 1)}>{copy.retry}</Button></>}
          <FormField label={copy.project}>
            <Select aria-label={copy.project} aria-busy={projectLoading} value={projectId} onChange={(event) => {
              const id = event.target.value;
              setProjectId(id);
              setSelectedProject(projectOptions.find((item) => item.id === id) ?? null);
            }}>
              <option value="">{copy.choose}</option>
              {projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </Select>
          </FormField>
          {!projectLoading && !projectError && projectResults.length === 0 && <p role="status">{projectSearch.trim() ? copy.noProjectMatches : copy.noProjects}</p>}
          {nextCursor && <Button variant="secondary" disabled={projectLoadingMore} onClick={() => void loadMoreProjects()}>
            {projectLoadingMore ? copy.loadingMore : copy.loadMore}
          </Button>}
          <Button variant="secondary" disabled={busy || !projectId || projectId === data.blueprint.handoffProjectId}
            onClick={() => void write('solution-blueprint-save', { id: data.blueprint?.id, handoffProjectId: projectId, status: 'handed_off' })}>
            {copy.handoff}
          </Button>
        </>}
      </>}
    </SectionCard>
  );
}
