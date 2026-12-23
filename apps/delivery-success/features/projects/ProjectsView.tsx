'use client';
import { useState } from 'react';
import type { Locale } from '@aqar/i18n';
import { PageHeader } from '@aqar/ui/page-header';
import { Button, Input, Select } from '@aqar/ui/primitives';
import type { DeliveryProject, ProjectDetail } from './projectService';

/**
 * The delivery chain: a project, the milestones it must reach, and the deliverables the client gets.
 *
 * One screen, because that is how the work happens - a project is opened, its milestones are set,
 * and the deliverables are attached to it in the same sitting. The screen owns no styling: the card,
 * the stack and the rows are the shared primitives' classes and the fields are the shared controls.
 */
export function ProjectsView({
  projects,
  detail,
  locale,
  onOpenProject,
  onCreateProject,
  onAddMilestone,
  onAddDeliverable,
}: {
  projects: DeliveryProject[];
  detail: ProjectDetail | null;
  locale: Locale;
  onOpenProject: (id: string) => void;
  onCreateProject: (input: { name: string; clientName: string }) => void;
  onAddMilestone: (input: { name: string }) => void;
  onAddDeliverable: (input: { name: string; kind: string; milestoneId: string | null }) => void;
}) {
  const copy = COPY[locale];
  const [name, setName] = useState('');
  const [clientName, setClientName] = useState('');
  const [milestoneName, setMilestoneName] = useState('');
  const [deliverableName, setDeliverableName] = useState('');
  const [deliverableKind, setDeliverableKind] = useState('document');
  const [milestoneId, setMilestoneId] = useState('');

  return (
    <main className="crm-foundation">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} subtitle={copy.subtitle} meta={copy.count(projects.length)} />

      <section className="crm-foundation-card">
        <h2 className="crm-foundation-title">{copy.newProject}</h2>
        <div className="crm-stack">
          <Input
            aria-label={copy.nameField}
            placeholder={copy.nameField}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <Input
            aria-label={copy.clientField}
            placeholder={copy.clientField}
            value={clientName}
            onChange={(event) => setClientName(event.target.value)}
          />
          <div className="crm-row">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => {
                if (!name.trim()) return;
                onCreateProject({ name: name.trim(), clientName: clientName.trim() });
                setName('');
                setClientName('');
              }}
            >
              {copy.create}
            </Button>
          </div>
        </div>
      </section>

      <section className="crm-foundation-card">
        <h2 className="crm-foundation-title">{copy.projectsHeading}</h2>
        {projects.length === 0 ? (
          <p className="crm-foundation-text">{copy.noProjects}</p>
        ) : (
          <ul className="crm-stack">
            {projects.map((project) => (
              <li className="crm-row" key={project.id}>
                <span className="crm-foundation-text" dir="auto">
                  {project.name}
                  {project.clientName ? ` · ${project.clientName}` : ''}
                </span>
                <span className="crm-row">
                  <span className="crm-foundation-text">
                    {project.status} · {project.health}
                  </span>
                  <Button type="button" variant="secondary" size="sm" onClick={() => onOpenProject(project.id)}>
                    {copy.open}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {detail && (
        <section className="crm-foundation-card">
          <h2 className="crm-foundation-title" dir="auto">
            {detail.project.name}
          </h2>
          <dl className="crm-stack">
            <div className="crm-row">
              <dt className="crm-foundation-text">{copy.client}</dt>
              <dd className="crm-foundation-text" dir="auto">
                {detail.project.clientName || copy.notRecorded}
              </dd>
            </div>
            <div className="crm-row">
              <dt className="crm-foundation-text">{copy.sla}</dt>
              <dd className="crm-foundation-text">{detail.project.slaTargetDays ?? copy.notRecorded}</dd>
            </div>
            <div className="crm-row">
              <dt className="crm-foundation-text">{copy.handover}</dt>
              <dd className="crm-foundation-text" dir="auto">
                {detail.project.handoverNotes || copy.notRecorded}
              </dd>
            </div>
          </dl>

          <h3 className="crm-foundation-title">{copy.milestones}</h3>
          {detail.milestones.length === 0 ? (
            <p className="crm-foundation-text">{copy.noMilestones}</p>
          ) : (
            <ul className="crm-stack">
              {detail.milestones.map((milestone) => (
                <li className="crm-row" key={milestone.id}>
                  <span className="crm-foundation-text" dir="auto">
                    {milestone.position + 1}. {milestone.name}
                  </span>
                  <span className="crm-foundation-text">{milestone.status}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="crm-row">
            <Input
              aria-label={copy.milestoneField}
              placeholder={copy.milestoneField}
              value={milestoneName}
              onChange={(event) => setMilestoneName(event.target.value)}
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                if (!milestoneName.trim()) return;
                onAddMilestone({ name: milestoneName.trim() });
                setMilestoneName('');
              }}
            >
              {copy.addMilestone}
            </Button>
          </div>

          <h3 className="crm-foundation-title">{copy.deliverables}</h3>
          {detail.deliverables.length === 0 ? (
            <p className="crm-foundation-text">{copy.noDeliverables}</p>
          ) : (
            <ul className="crm-stack">
              {detail.deliverables.map((deliverable) => (
                <li className="crm-row" key={deliverable.id}>
                  <span className="crm-foundation-text" dir="auto">
                    {deliverable.name}
                  </span>
                  <span className="crm-foundation-text">
                    {deliverable.kind} · {deliverable.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="crm-stack">
            <Input
              aria-label={copy.deliverableField}
              placeholder={copy.deliverableField}
              value={deliverableName}
              onChange={(event) => setDeliverableName(event.target.value)}
            />
            <div className="crm-row">
              <Select
                aria-label={copy.kindField}
                value={deliverableKind}
                onChange={(event) => setDeliverableKind(event.target.value)}
              >
                <option value="document">{copy.kindDocument}</option>
                <option value="access">{copy.kindAccess}</option>
                <option value="training">{copy.kindTraining}</option>
                <option value="handover">{copy.kindHandover}</option>
                <option value="other">{copy.kindOther}</option>
              </Select>
              <Select
                aria-label={copy.milestonePick}
                value={milestoneId}
                onChange={(event) => setMilestoneId(event.target.value)}
              >
                <option value="">{copy.noMilestonePick}</option>
                {detail.milestones.map((milestone) => (
                  <option key={milestone.id} value={milestone.id}>
                    {milestone.name}
                  </option>
                ))}
              </Select>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (!deliverableName.trim()) return;
                  onAddDeliverable({
                    name: deliverableName.trim(),
                    kind: deliverableKind,
                    milestoneId: milestoneId || null,
                  });
                  setDeliverableName('');
                }}
              >
                {copy.addDeliverable}
              </Button>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}

const COPY = {
  en: {
    eyebrow: 'Delivery & Success',
    title: 'Delivery projects',
    subtitle: 'The project, the milestones it must reach and what the client receives.',
    count: (total: number) => `${total} projects`,
    newProject: 'New project',
    nameField: 'Project name',
    clientField: 'Client',
    create: 'Create project',
    projectsHeading: 'Projects',
    noProjects: 'No delivery project yet. The first one starts above.',
    open: 'Open',
    client: 'Client',
    sla: 'SLA target (days)',
    handover: 'Handover notes',
    notRecorded: 'Not recorded yet',
    milestones: 'Milestones',
    noMilestones: 'No milestone recorded.',
    milestoneField: 'Milestone',
    addMilestone: 'Add milestone',
    deliverables: 'Deliverables',
    noDeliverables: 'No deliverable recorded.',
    deliverableField: 'Deliverable',
    kindField: 'Deliverable kind',
    kindDocument: 'Document',
    kindAccess: 'Access',
    kindTraining: 'Training',
    kindHandover: 'Handover',
    kindOther: 'Other',
    milestonePick: 'Milestone this belongs to',
    noMilestonePick: 'Not tied to a milestone',
    addDeliverable: 'Add deliverable',
  },
  ar: {
    eyebrow: 'التسليم والنجاح',
    title: 'مشاريع التسليم',
    subtitle: 'المشروع، والمراحل اللي لازم يوصلها، واللي العميل بيستلمه.',
    count: (total: number) => `${total} مشروع`,
    newProject: 'مشروع جديد',
    nameField: 'اسم المشروع',
    clientField: 'العميل',
    create: 'أنشئ المشروع',
    projectsHeading: 'المشاريع',
    noProjects: 'مفيش مشروع تسليم لسه. الأول بيبدأ من فوق.',
    open: 'افتح',
    client: 'العميل',
    sla: 'هدف الـSLA (أيام)',
    handover: 'ملاحظات التسليم',
    notRecorded: 'لسه مش مسجّل',
    milestones: 'المراحل',
    noMilestones: 'مفيش مرحلة مسجّلة.',
    milestoneField: 'المرحلة',
    addMilestone: 'أضف مرحلة',
    deliverables: 'المخرجات',
    noDeliverables: 'مفيش مخرج مسجّل.',
    deliverableField: 'المخرج',
    kindField: 'نوع المخرج',
    kindDocument: 'مستند',
    kindAccess: 'صلاحية وصول',
    kindTraining: 'تدريب',
    kindHandover: 'تسليم',
    kindOther: 'أخرى',
    milestonePick: 'المرحلة اللي يتبعها',
    noMilestonePick: 'مش مرتبط بمرحلة',
    addDeliverable: 'أضف مخرج',
  },
} as const;
