'use client';
import { useRef, useState } from 'react';
import { fetchCompanyCard } from '@aqar/api-client';
import { ClientName } from '@aqar/ui/shell';
import type { Locale } from '@aqar/i18n';
import { PageHeader } from '@aqar/ui/page-header';
import { Button, FormField, Input, Select } from '@aqar/ui/primitives';
import {
  deliverableKindLabel,
  deliverableKindOptions,
  deliverableStatusOptions,
  milestoneStatusOptions,
  projectHealthLabel,
  projectStatusLabel,
} from './projectLabels';
import type { DeliveryProject, ProjectDetail, ProjectPatch } from './projectService';
import { ProjectRecord, dayOf } from './ProjectRecord';
import { WonOpportunities } from './WonOpportunities';
import { ProjectLinks } from './ProjectLinks';
import { ProjectChecklist } from './ProjectChecklist';
import { ProjectDocuments } from './ProjectDocuments';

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
  onLinkProject,
  onStartFromOpportunity,
  onSaveProject,
  onMilestoneStatus,
  onDeliverableStatus,
  actionError,
}: {
  projects: DeliveryProject[];
  detail: ProjectDetail | null;
  locale: Locale;
  onOpenProject: (id: string) => void;
  /** Each write answers whether it was saved, so a form keeps what was typed when it was not. */
  onCreateProject: (input: { name: string; clientName: string }) => Promise<boolean>;
  onStartFromOpportunity: (opportunityId: string) => Promise<boolean>;
  onSaveProject: (patch: ProjectPatch) => Promise<boolean>;
  onMilestoneStatus: (id: string, status: string) => Promise<boolean>;
  onDeliverableStatus: (id: string, status: string) => Promise<boolean>;
  actionError: string | null;
  onAddMilestone: (input: { name: string }) => Promise<boolean>;
  onLinkProject: (links: { companyId?: string; opportunityId?: string }) => Promise<void>;
  onAddDeliverable: (input: { name: string; kind: string; milestoneId: string | null }) => Promise<boolean>;
}) {
  const copy = COPY[locale];
  const [name, setName] = useState('');
  const [clientName, setClientName] = useState('');
  const [milestoneName, setMilestoneName] = useState('');
  const [deliverableName, setDeliverableName] = useState('');
  const [deliverableKind, setDeliverableKind] = useState('document');
  const [milestoneId, setMilestoneId] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [checklistError, setChecklistError] = useState<string | null>(null);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);
  const [documentError, setDocumentError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  // The picker belongs to the project that is open. A milestone from a project the reader has since
  // left is not a choice for this one, so it is treated as unset rather than carried across.
  const activeMilestoneId = detail?.milestones.some((milestone) => milestone.id === milestoneId) ? milestoneId : '';

  return (
    <section className="crm-foundation">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} subtitle={copy.subtitle} meta={copy.count(projects.length)} />

      {actionError && (
        <p className="crm-foundation-text crm-foundation-accent" role="alert">
          {actionError}
        </p>
      )}

      <section className="crm-foundation-card">
        <h2 className="crm-foundation-title">{copy.newProject}</h2>
        <div className="crm-stack">
          <WonOpportunities locale={locale} onStart={onStartFromOpportunity} />
          <FormField label={copy.nameField} required error={nameError}>
            <Input
              ref={nameRef}
              aria-invalid={nameError ? true : undefined}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (nameError) setNameError(null);
              }}
            />
          </FormField>
          <FormField label={copy.clientField}>
            <Input value={clientName} onChange={(event) => setClientName(event.target.value)} />
          </FormField>
          <div className="crm-row">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => {
                if (!name.trim()) {
                  // Say it where the reader is, and put the cursor where the fix is.
                  setNameError(copy.nameRequired);
                  nameRef.current?.focus();
                  return;
                }
                setNameError(null);
                void onCreateProject({ name: name.trim(), clientName: clientName.trim() }).then((saved) => {
                  if (!saved) return;
                  setName('');
                  setClientName('');
                });
              }}
            >
              {copy.create}
            </Button>
          </div>
          {nameError && (
            <p className="crm-foundation-text crm-foundation-accent" role="alert">
              {nameError}
            </p>
          )}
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
                    {projectStatusLabel(project.status, locale)} · {projectHealthLabel(project.health, locale)}
                    {project.dueAt ? ` · ${copy.dueOn} ${dayOf(project.dueAt)}` : ''}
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
              <dt className="crm-foundation-text">{copy.company}</dt>
              <dd className="crm-foundation-text" dir="auto">
                {detail.project.companyId && detail.project.companyName ? (
                  <ClientName companyId={detail.project.companyId} name={detail.project.companyName} load={fetchCompanyCard} className="hover:text-[var(--accent-text)] hover:underline" />
                ) : (
                  copy.notLinked
                )}
              </dd>
            </div>
            <div className="crm-row">
              <dt className="crm-foundation-text">{copy.opportunity}</dt>
              <dd className="crm-foundation-text" dir="auto">
                {detail.project.opportunityName || copy.notLinked}
              </dd>
            </div>
          </dl>

          <ProjectRecord key={`record-${detail.project.id}`} project={detail.project} locale={locale} onSave={onSaveProject} />
          <ProjectLinks key={detail.project.id} project={detail.project} locale={locale} onSave={onLinkProject} />
          <ProjectChecklist
            projectId={detail.project.id}
            kind="qualification"
            copy={{
              title: copy.checklist,
              empty: copy.noChecklist,
              progress: copy.checklistProgress,
              failed: copy.checklistFailed,
              labelField: copy.checklistField,
              add: copy.addCriterion,
              states: copy.checklistStates,
              markMet: copy.markMet,
              markWaived: copy.markWaived,
              markPending: copy.markPending,
            }}
            onError={setChecklistError}
          />
          {checklistError && <p role="alert" className="crm-foundation-text">{checklistError}</p>}

          <ProjectChecklist
            projectId={detail.project.id}
            kind="onboarding"
            copy={{
              title: copy.onboarding,
              empty: copy.noOnboarding,
              progress: copy.checklistProgress,
              failed: copy.onboardingFailed,
              labelField: copy.onboardingField,
              add: copy.addOnboardingStep,
              states: copy.onboardingStates,
              markMet: copy.markDone,
              markWaived: copy.markNotNeeded,
              markPending: copy.markPending,
            }}
            starter={{ label: copy.startOnboarding, steps: copy.onboardingSteps }}
            onError={setOnboardingError}
          />
          {onboardingError && <p role="alert" className="crm-foundation-text">{onboardingError}</p>}

          <ProjectDocuments
            projectId={detail.project.id}
            copy={{
              title: copy.documents,
              empty: copy.noDocuments,
              upload: copy.uploadDocument,
              tooLarge: copy.documentTooLarge,
              failed: copy.documentFailed,
              loadFailed: copy.documentsLoadFailed,
            }}
            onError={setDocumentError}
          />
          {documentError && <p role="alert" className="crm-foundation-text">{documentError}</p>}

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
                  <Select
                    aria-label={`${copy.milestoneStatus}: ${milestone.name}`}
                    value={milestone.status}
                    onValueChange={(status) => void onMilestoneStatus(milestone.id, status)}
                  >
                    {milestoneStatusOptions(locale).map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </Select>
                </li>
              ))}
            </ul>
          )}
          <div className="crm-row">
            <FormField label={copy.milestoneField}>
              <Input value={milestoneName} onChange={(event) => setMilestoneName(event.target.value)} />
            </FormField>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                if (!milestoneName.trim()) return;
                void onAddMilestone({ name: milestoneName.trim() }).then((saved) => {
                  if (saved) setMilestoneName('');
                });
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
                    {deliverable.name} · {deliverableKindLabel(deliverable.kind, locale)}
                  </span>
                  <Select
                    aria-label={`${copy.deliverableStatus}: ${deliverable.name}`}
                    value={deliverable.status}
                    onValueChange={(status) => void onDeliverableStatus(deliverable.id, status)}
                  >
                    {deliverableStatusOptions(locale).map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </Select>
                </li>
              ))}
            </ul>
          )}
          <div className="crm-stack">
            <FormField label={copy.deliverableField}>
              <Input value={deliverableName} onChange={(event) => setDeliverableName(event.target.value)} />
            </FormField>
            <div className="crm-row">
              <FormField label={copy.kindField}>
                <Select value={deliverableKind} onChange={(event) => setDeliverableKind(event.target.value)}>
                  {deliverableKindOptions(locale).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label={copy.milestonePick}>
                <Select value={activeMilestoneId} onChange={(event) => setMilestoneId(event.target.value)}>
                  <option value="">{copy.noMilestonePick}</option>
                  {detail.milestones.map((milestone) => (
                    <option key={milestone.id} value={milestone.id}>
                      {milestone.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (!deliverableName.trim()) return;
                  void onAddDeliverable({
                    name: deliverableName.trim(),
                    kind: deliverableKind,
                    milestoneId: activeMilestoneId || null,
                  }).then((saved) => {
                    if (saved) setDeliverableName('');
                  });
                }}
              >
                {copy.addDeliverable}
              </Button>
            </div>
          </div>
        </section>
      )}
    </section>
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
    nameRequired: 'A project name is required.',
    clientField: 'Client',
    create: 'Create project',
    projectsHeading: 'Projects',
    noProjects: 'No delivery project yet. The first one starts above.',
    open: 'Open',
    client: 'Client',
    company: 'Company',
    opportunity: 'Opportunity',
    notLinked: 'Not linked yet',
    documents: 'Client documents',
    noDocuments: 'No document uploaded yet.',
    uploadDocument: 'Upload a document',
    documentTooLarge: (limit: string) => `That file is larger than ${limit}.`,
    documentFailed: 'The document could not be uploaded.',
    documentsLoadFailed: 'The documents could not be loaded.',
    checklist: 'Qualification checklist',
    noChecklist: 'No criterion recorded yet.',
    checklistFailed: 'The checklist could not be loaded or saved. Try again.',
    checklistField: 'Criterion',
    addCriterion: 'Add criterion',
    checklistStates: { pending: 'Pending', met: 'Met', waived: 'Waived' },
    markMet: 'Met',
    markWaived: 'Waived',
    markPending: 'Pending',
    checklistProgress: (settled: number, total: number) => `${settled} of ${total} settled`,
    onboarding: 'Client onboarding',
    noOnboarding: 'Onboarding has not started. Start from the usual steps, or add your own.',
    onboardingFailed: 'The onboarding steps could not be loaded or saved. Try again.',
    onboardingField: 'Onboarding step',
    addOnboardingStep: 'Add step',
    onboardingStates: { pending: 'Pending', met: 'Done', waived: 'Not needed' },
    markDone: 'Done',
    markNotNeeded: 'Not needed',
    startOnboarding: 'Start with the usual steps',
    onboardingSteps: [
      'Hold the kickoff meeting',
      'Agree the contact person on each side',
      'Agree the milestones and their dates',
      'Receive the accounts and access we need',
      'Receive the client’s data and content',
      'Train the client’s team',
    ],
    dueOn: 'due',
    milestoneStatus: 'Milestone status',
    deliverableStatus: 'Deliverable status',
    notRecorded: 'Not recorded yet',
    milestones: 'Milestones',
    noMilestones: 'No milestone recorded.',
    milestoneField: 'Milestone',
    addMilestone: 'Add milestone',
    deliverables: 'Deliverables',
    noDeliverables: 'No deliverable recorded.',
    deliverableField: 'Deliverable',
    kindField: 'Deliverable kind',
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
    nameRequired: 'اسم المشروع مطلوب.',
    clientField: 'العميل',
    create: 'أنشئ المشروع',
    projectsHeading: 'المشاريع',
    noProjects: 'مفيش مشروع تسليم لسه. الأول بيبدأ من فوق.',
    open: 'افتح',
    client: 'العميل',
    company: 'الشركة',
    opportunity: 'الفرصة التجارية',
    notLinked: 'لسه مش مربوط',
    documents: 'مستندات العميل',
    noDocuments: 'مفيش مستند مرفوع لسه.',
    uploadDocument: 'ارفع مستند',
    documentTooLarge: (limit: string) => `الملف أكبر من ${limit}.`,
    documentFailed: 'المستند مرفوعش.',
    documentsLoadFailed: 'المستندات محملتش.',
    checklist: 'قائمة التأهيل',
    noChecklist: 'مفيش بند متسجل لسه.',
    checklistFailed: 'تعذر تحميل قائمة التأهيل أو حفظها. جرّب تاني.',
    checklistField: 'البند',
    addCriterion: 'إضافة بند',
    checklistStates: { pending: 'قيد الانتظار', met: 'متحقق', waived: 'متنازل عنه' },
    markMet: 'متحقق',
    markWaived: 'تنازل',
    markPending: 'انتظار',
    checklistProgress: (settled: number, total: number) => `خلص ${settled} من ${total}`,
    onboarding: 'تجهيز العميل',
    noOnboarding: 'التجهيز لسه مابدأش. ابدأ بالخطوات المعتادة، أو ضيف خطواتك.',
    onboardingFailed: 'تعذر تحميل خطوات التجهيز أو حفظها. جرّب تاني.',
    onboardingField: 'خطوة التجهيز',
    addOnboardingStep: 'إضافة خطوة',
    onboardingStates: { pending: 'قيد الانتظار', met: 'تمت', waived: 'مش مطلوبة' },
    markDone: 'تمت',
    markNotNeeded: 'مش مطلوبة',
    startOnboarding: 'ابدأ بالخطوات المعتادة',
    onboardingSteps: [
      'اجتماع البداية مع العميل',
      'تحديد المسؤول من كل طرف',
      'الاتفاق على المراحل ومواعيدها',
      'استلام الحسابات والصلاحيات المطلوبة',
      'استلام بيانات العميل والمحتوى',
      'تدريب فريق العميل',
    ],
    dueOn: 'التسليم',
    milestoneStatus: 'حالة المرحلة',
    deliverableStatus: 'حالة المخرج',
    notRecorded: 'لسه مش مسجّل',
    milestones: 'المراحل',
    noMilestones: 'مفيش مرحلة مسجّلة.',
    milestoneField: 'المرحلة',
    addMilestone: 'أضف مرحلة',
    deliverables: 'المخرجات',
    noDeliverables: 'مفيش مخرج مسجّل.',
    deliverableField: 'المخرج',
    kindField: 'نوع المخرج',
    milestonePick: 'المرحلة اللي يتبعها',
    noMilestonePick: 'مش مرتبط بمرحلة',
    addDeliverable: 'أضف مخرج',
  },
} as const;
