'use client';
import { useEffect, useState } from 'react';
import { callApi } from '@aqar/api-client';
import type { Locale } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { Alert } from '@aqar/ui/layout';
import { Button, FormField, Select } from '@aqar/ui/primitives';
import { SectionCard } from '@aqar/ui/workspace';

type Proposal = { id: string; reference: string | null; clientName: string; status: string };
type Project = { id: string; name: string };
type Blueprint = { id: string; handoffProjectId: string | null };
type Provenance = { producedProposalId: string | null; proposal: Proposal | null };

const COPY = {
  en: {
    title: 'Solution handoffs', proposal: 'Commercial proposal', project: 'Delivery project',
    choose: 'Choose a record', linkProposal: 'Link proposal', clear: 'Clear proposal link',
    handoff: 'Hand off to project', noBlueprint: 'Create a blueprint before handing off.',
    retry: 'Retry', empty: 'No records available.', current: 'Current link',
    loading: 'Loading…', unavailable: 'Project unavailable',
  },
  ar: {
    title: 'روابط الحل', proposal: 'العرض التجاري', project: 'مشروع التسليم',
    choose: 'اختر سجلًا', linkProposal: 'ربط العرض', clear: 'إزالة رابط العرض',
    handoff: 'تسليم للمشروع', noBlueprint: 'أنشئ مخطط التسليم أولًا.',
    retry: 'إعادة المحاولة', empty: 'لا توجد سجلات متاحة.', current: 'الرابط الحالي',
    loading: 'بيحمّل…', unavailable: 'المشروع غير متاح',
  },
} as const;

export function SolutionHandoffPanel({ briefId, locale }: { briefId: string; locale: Locale }) {
  const copy = COPY[locale];
  const [data, setData] = useState<{
    provenance: Provenance; proposals: Proposal[]; blueprint: Blueprint | null; projects: Project[];
  } | null>(null);
  const [proposalId, setProposalId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [projectError, setProjectError] = useState(false);

  useEffect(() => {
    let active = true;
    setData(null);
    setError(null);
    setProjectError(false);
    void Promise.all([
      callApi<{ provenance: Provenance }>('solution-brief-provenance', { briefId }),
      callApi<{ proposals: Proposal[] }>('commercial-proposals', { limit: 100 }),
      callApi<{ blueprint: Blueprint | null }>('solution-blueprint-get', { briefId }),
      callApi<{ projects: Project[] }>('delivery-projects-page', { limit: 100 }),
    ]).then(([p, list, plan, delivery]) => {
      if (!active) return;
      setData({ provenance: p.provenance, proposals: list.proposals ?? [], blueprint: plan.blueprint, projects: delivery.projects ?? [] });
      setProposalId(p.provenance.producedProposalId ?? '');
      setProjectId(plan.blueprint?.handoffProjectId ?? '');
      const linkedId = plan.blueprint?.handoffProjectId;
      if (linkedId && !delivery.projects.some(project => project.id === linkedId)) {
        void callApi<{ project: Project }>('delivery-project-get', { id: linkedId }).then(
          ({ project }) => {
            if (active) setData(held => held ? { ...held, projects: [project, ...held.projects.filter(p => p.id !== project.id)] } : held);
          },
          () => { if (active) setProjectError(true); },
        );
      }
    }).catch((err: unknown) => {
      if (active) setError(formatAppError(err, locale));
    });
    return () => { active = false; };
  }, [briefId, locale, revision]);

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
  const unresolvedProjectId = data?.blueprint?.handoffProjectId && !data.projects.some((item) => item.id === data.blueprint?.handoffProjectId)
    ? data.blueprint.handoffProjectId : null;
  const projects = unresolvedProjectId && data
    ? [{ id: unresolvedProjectId, name: projectError ? copy.unavailable : copy.loading }, ...data.projects]
    : (data?.projects ?? []);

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
          <FormField label={copy.project}>
            <Select aria-label={copy.project} value={projectId} onChange={(event) => setProjectId(event.target.value)}>
              <option value="">{copy.choose}</option>
              {projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </Select>
          </FormField>
          {projectError && <><Alert tone="error">{locale === 'ar' ? 'تعذر تحميل اسم المشروع المرتبط.' : 'The linked project could not be loaded.'}</Alert>
            <Button variant="secondary" onClick={() => setRevision(value => value + 1)}>{copy.retry}</Button></>}
          {!projects.length && <p>{copy.empty}</p>}
          <Button variant="secondary" disabled={busy || !projectId || projectId === data.blueprint.handoffProjectId}
            onClick={() => void write('solution-blueprint-save', { id: data.blueprint?.id, handoffProjectId: projectId, status: 'handed_off' })}>
            {copy.handoff}
          </Button>
        </>}
      </>}
    </SectionCard>
  );
}
