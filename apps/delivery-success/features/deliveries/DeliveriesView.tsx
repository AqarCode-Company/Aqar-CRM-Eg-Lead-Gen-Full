'use client';
import { useState } from 'react';
import type { Locale } from '@aqar/i18n';
import { PageHeader } from '@aqar/ui/page-header';
import { Button, Input } from '@aqar/ui/primitives';
import type { WorkflowInstance, WorkflowTemplate } from '../workflow/workflowService';

/**
 * Delivery runs.
 *
 * Two real reads of the workflow engine: the playbooks a delivery can start from (templates with a
 * published version), and one run by id - its current stage, its stage history and its approvals.
 * Both are read-only; starting or moving a run is not part of this screen yet, and it says so.
 */
export function DeliveriesView({
  playbooks,
  run,
  notFoundId,
  locale,
  onOpenRun,
}: {
  playbooks: WorkflowTemplate[];
  run: WorkflowInstance | null;
  notFoundId: string | null;
  locale: Locale;
  onOpenRun: (instanceId: string) => void;
}) {
  const copy = COPY[locale];
  const [instanceId, setInstanceId] = useState('');

  return (
    <main className="crm-foundation">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} subtitle={copy.subtitle} />

      <section className="crm-foundation-card">
        <h2 className="crm-foundation-title">{copy.playbooksHeading}</h2>
        {playbooks.length === 0 ? (
          <p className="crm-foundation-text">{copy.noPlaybooks}</p>
        ) : (
          <ul className="crm-stack">
            {playbooks.map((playbook) => {
              const published = playbook.versions.filter((version) => version.status === 'published');
              const latest = published[published.length - 1];
              return (
                <li className="crm-row" key={playbook.id}>
                  <span className="crm-foundation-text" dir="auto">
                    {playbook.name}
                  </span>
                  <span className="crm-foundation-text" dir="ltr">
                    {copy.publishedVersion(latest?.versionNo ?? 0, formatDate(latest?.publishedAt ?? null, locale))}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="crm-foundation-card">
        <h2 className="crm-foundation-title">{copy.lookupHeading}</h2>
        {/* A screen does not own form markup - the style layer keeps it in the shared primitives -
            so the lookup is a field and a button that calls the same handler. */}
        <div className="crm-row">
          <Input
            aria-label={copy.lookupLabel}
            placeholder={copy.lookupPlaceholder}
            value={instanceId}
            onChange={(event) => setInstanceId(event.target.value)}
          />
          <Button type="button" variant="primary" size="sm" onClick={() => onOpenRun(instanceId)}>
            {copy.open}
          </Button>
        </div>
        {notFoundId && <p className="crm-foundation-text crm-foundation-accent">{copy.notFound(notFoundId)}</p>}
        {run && (
          <dl className="crm-stack">
            <div className="crm-row">
              <dt className="crm-foundation-text">{copy.runTitle}</dt>
              <dd className="crm-foundation-text" dir="auto">
                {run.title || run.id}
              </dd>
            </div>
            <div className="crm-row">
              <dt className="crm-foundation-text">{copy.runStatus}</dt>
              <dd className="crm-foundation-text">{run.status}</dd>
            </div>
            <div className="crm-row">
              <dt className="crm-foundation-text">{copy.runStage}</dt>
              <dd className="crm-foundation-text">{run.currentStageName}</dd>
            </div>
            <div className="crm-row">
              <dt className="crm-foundation-text">{copy.runStarted}</dt>
              <dd className="crm-foundation-text">{formatDate(run.startedAt, locale) ?? copy.notRecorded}</dd>
            </div>
            <div className="crm-row">
              <dt className="crm-foundation-text">{copy.runStages}</dt>
              <dd className="crm-foundation-text">
                {run.runs.length === 0
                  ? copy.noStages
                  : run.runs.map((item) => `${item.runNo}. ${item.stageName} (${item.status})`).join(' · ')}
              </dd>
            </div>
            <div className="crm-row">
              <dt className="crm-foundation-text">{copy.runApprovals}</dt>
              <dd className="crm-foundation-text">
                {run.approvals.length === 0
                  ? copy.noApprovals
                  : run.approvals.map((item) => `#${item.requestNo} ${item.status}`).join(' · ')}
              </dd>
            </div>
          </dl>
        )}
      </section>

      <p className="crm-foundation-text crm-foundation-accent">{copy.readOnly}</p>
    </main>
  );
}

function formatDate(iso: string | null, locale: Locale): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { dateStyle: 'medium' }).format(date);
}

const COPY = {
  en: {
    eyebrow: 'Delivery & Success',
    title: 'Delivery runs',
    subtitle: 'The playbooks a delivery can start from, and any run by its id.',
    playbooksHeading: 'Playbooks',
    noPlaybooks: 'No playbook has a published version yet, so there is nothing to deliver from.',
    publishedVersion: (versionNo: number, publishedAt: string | null) =>
      `v${versionNo}${publishedAt ? ` · published ${publishedAt}` : ''}`,
    lookupHeading: 'Open a delivery run',
    lookupLabel: 'Delivery run id',
    lookupPlaceholder: 'Run id',
    open: 'Open',
    notFound: (id: string) => `No delivery run with id "${id}" in this workspace.`,
    runTitle: 'Run',
    runStatus: 'Status',
    runStage: 'Current stage',
    runStarted: 'Started',
    runStages: 'Stage history',
    runApprovals: 'Approvals',
    noStages: 'No stage recorded yet',
    noApprovals: 'No approval requested',
    notRecorded: 'Not recorded',
    readOnly: 'Read-only: starting, moving and approving a run are not part of this screen yet.',
  },
  ar: {
    eyebrow: 'التسليم والنجاح',
    title: 'جولات التسليم',
    subtitle: 'الـplaybooks اللي التسليم بيبدأ منها، وأي جولة برقمها.',
    playbooksHeading: 'الـplaybooks',
    noPlaybooks: 'مفيش playbook له نسخة منشورة لسه، يعني مفيش حاجة التسليم يبدأ منها.',
    publishedVersion: (versionNo: number, publishedAt: string | null) =>
      `v${versionNo}${publishedAt ? ` · اتنشر ${publishedAt}` : ''}`,
    lookupHeading: 'افتح جولة تسليم',
    lookupLabel: 'رقم جولة التسليم',
    lookupPlaceholder: 'رقم الجولة',
    open: 'افتح',
    notFound: (id: string) => `مفيش جولة تسليم بالرقم "${id}" في مساحة العمل دي.`,
    runTitle: 'الجولة',
    runStatus: 'الحالة',
    runStage: 'المرحلة الحالية',
    runStarted: 'بدأت',
    runStages: 'تاريخ المراحل',
    runApprovals: 'الموافقات',
    noStages: 'لسه مفيش مرحلة مسجّلة',
    noApprovals: 'مفيش موافقة مطلوبة',
    notRecorded: 'مش مسجّل',
    readOnly: 'قراءة فقط: بدء أو تحريك أو اعتماد جولة لسه مش جزء من الشاشة دي.',
  },
} as const;
