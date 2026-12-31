'use client';
import { useState } from 'react';
import { CalendarDays, Flag, PackageCheck, Timer } from 'lucide-react';
import type { Locale } from '@aqar/i18n';
import { fetchCompanyCard } from '@aqar/api-client';
import { ClientName } from '@aqar/ui/shell';
import { Alert, Page } from '@aqar/ui/layout';
import { Button, FormField, Input, Select, StatusText } from '@aqar/ui/primitives';
import { DataCard, FactsGrid, RecordItem, RecordList, SectionCard, SplitLayout, SummaryCard, SummaryGrid } from '@aqar/ui/workspace';
import {
  deliverableKindLabel,
  deliverableKindOptions,
  deliverableStatusOptions,
  milestoneStatusOptions,
  projectHealthLabel,
  projectHealthTone,
  projectCompanyName,
  projectStatusLabel,
  projectStatusTone,
} from './projectLabels';
import { PROJECT_COPY } from './projectCopy';
import type { ProjectDetail, ProjectPatch } from './projectService';
import { ProjectRecord, dayText } from './ProjectRecord';
import { ProjectLinks } from './ProjectLinks';
import { ProjectChecklist } from './ProjectChecklist';
import { ProjectDocuments } from './ProjectDocuments';
import { ProjectDelivers } from './ProjectDelivers';
import { ProjectCosts } from './ProjectCosts';
import { ProjectExpansions } from './ProjectExpansions';
import { ProjectBlueprints } from './ProjectBlueprints';

/**
 * One project: where it stands, the milestones it must reach, the deliverables the client gets, and
 * beside them the client, the two checklists and the documents.
 */
export function ProjectDetailView({
  detail,
  locale,
  actionError,
  onBack,
  onAddMilestone,
  onAddDeliverable,
  onLinkProject,
  onSaveProject,
  onMilestoneStatus,
  onDeliverableStatus,
}: {
  detail: ProjectDetail;
  locale: Locale;
  actionError: string | null;
  onBack: () => void;
  /** Each write answers whether it was saved, so a field keeps what was typed when it was not. */
  onSaveProject: (patch: ProjectPatch) => Promise<boolean>;
  onMilestoneStatus: (id: string, status: string) => Promise<boolean>;
  onDeliverableStatus: (id: string, status: string) => Promise<boolean>;
  onAddMilestone: (input: { name: string }) => Promise<boolean>;
  onLinkProject: (links: { companyId?: string; opportunityId?: string }) => Promise<void>;
  onAddDeliverable: (input: { name: string; kind: string; milestoneId: string | null }) => Promise<boolean>;
}) {
  const copy = PROJECT_COPY[locale];
  const { project, milestones, deliverables } = detail;
  const companyName = projectCompanyName(project, locale);
  const [milestoneName, setMilestoneName] = useState('');
  const [deliverableName, setDeliverableName] = useState('');
  const [deliverableKind, setDeliverableKind] = useState('document');
  const [milestoneId, setMilestoneId] = useState('');
  // A new key reads the acceptance criteria again after the delivered systems were added to them.
  const [criteriaRead, setCriteriaRead] = useState(0);
  const reached = milestones.filter((milestone) => milestone.status === 'reached').length;
  const accepted = deliverables.filter((deliverable) => deliverable.status === 'accepted').length;
  const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

  return (
    <Page
      title={project.name}
      subtitle={project.clientName || undefined}
      back={{ label: copy.back, onClick: onBack }}
      badge={
        <>
          <StatusText tone={projectStatusTone(project.status)}>{projectStatusLabel(project.status, locale)}</StatusText>
          <StatusText tone={projectHealthTone(project.health)}>{projectHealthLabel(project.health, locale)}</StatusText>
        </>
      }
    >
      {actionError && <Alert tone="error">{actionError}</Alert>}

      <SummaryGrid label={project.name}>
        <SummaryCard icon={Flag} label={copy.milestonesReached} value={`${reached} / ${milestones.length}`} share={share(reached, milestones.length)} />
        <SummaryCard icon={PackageCheck} label={copy.deliverablesAccepted} value={`${accepted} / ${deliverables.length}`} share={share(accepted, deliverables.length)} />
        <SummaryCard icon={CalendarDays} label={copy.dueDate} value={dayText(project.dueAt, locale) || '—'} />
        <SummaryCard icon={Timer} label={copy.sla} value={project.slaTargetDays === null ? '—' : copy.days(project.slaTargetDays)} />
      </SummaryGrid>

      <SplitLayout
        main={
          <>
            <ProjectRecord project={project} locale={locale} onSave={onSaveProject} />
            <ProjectExpansions key={project.id} project={project} initial={detail.expansions ?? []} locale={locale} />
            {!!detail.blueprints?.length && <ProjectBlueprints blueprints={detail.blueprints} locale={locale} />}

            <DataCard
              title={copy.milestones}
              count={milestones.length}
              empty={milestones.length === 0 ? <p className="crm-card-heading-note">{copy.noMilestones}</p> : null}
              footer={
                <div className="crm-row" data-align="end" data-space="loose">
                  <FormField label={copy.milestoneField} className="min-w-0 flex-1">
                    <Input value={milestoneName} onChange={(event) => setMilestoneName(event.target.value)} />
                  </FormField>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!milestoneName.trim()}
                    onClick={() => {
                      void onAddMilestone({ name: milestoneName.trim() }).then((saved) => {
                        if (saved) setMilestoneName('');
                      });
                    }}
                  >
                    {copy.addMilestone}
                  </Button>
                </div>
              }
            >
              <RecordList label={copy.milestones}>
                {milestones.map((milestone) => (
                  <RecordItem
                    key={milestone.id}
                    title={<span dir="auto">{`${milestone.position + 1}. ${milestone.name}`}</span>}
                    actions={
                      <Select
                        className="crm-row-select"
                        aria-label={`${copy.milestoneStatus}: ${milestone.name}`}
                        value={milestone.status}
                        onValueChange={(status) => void onMilestoneStatus(milestone.id, status)}
                      >
                        {milestoneStatusOptions(locale).map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </Select>
                    }
                  />
                ))}
              </RecordList>
            </DataCard>

            <DataCard
              title={copy.deliverables}
              count={deliverables.length}
              empty={deliverables.length === 0 ? <p className="crm-card-heading-note">{copy.noDeliverables}</p> : null}
              footer={
                <div className="crm-row" data-align="end" data-space="loose">
                  <FormField label={copy.deliverableField} className="min-w-0 flex-1">
                    <Input value={deliverableName} onChange={(event) => setDeliverableName(event.target.value)} />
                  </FormField>
                  <FormField label={copy.kindField} className="min-w-0 flex-1">
                    <Select value={deliverableKind} onChange={(event) => setDeliverableKind(event.target.value)}>
                      {deliverableKindOptions(locale).map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </Select>
                  </FormField>
                  <FormField label={copy.milestonePick} className="min-w-0 flex-1">
                    <Select value={milestoneId} onChange={(event) => setMilestoneId(event.target.value)}>
                      <option value="">{copy.noMilestonePick}</option>
                      {milestones.map((milestone) => (
                        <option key={milestone.id} value={milestone.id}>{milestone.name}</option>
                      ))}
                    </Select>
                  </FormField>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!deliverableName.trim()}
                    onClick={() => {
                      void onAddDeliverable({
                        name: deliverableName.trim(),
                        kind: deliverableKind,
                        milestoneId: milestoneId || null,
                      }).then((saved) => {
                        if (saved) setDeliverableName('');
                      });
                    }}
                  >
                    {copy.addDeliverable}
                  </Button>
                </div>
              }
            >
              <RecordList label={copy.deliverables}>
                {deliverables.map((deliverable) => (
                  <RecordItem
                    key={deliverable.id}
                    title={<span dir="auto">{deliverable.name}</span>}
                    detail={deliverableKindLabel(deliverable.kind, locale)}
                    actions={
                      <Select
                        className="crm-row-select"
                        aria-label={`${copy.deliverableStatus}: ${deliverable.name}`}
                        value={deliverable.status}
                        onValueChange={(status) => void onDeliverableStatus(deliverable.id, status)}
                      >
                        {deliverableStatusOptions(locale).map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </Select>
                    }
                  />
                ))}
              </RecordList>
            </DataCard>
          </>
        }
        aside={
          <>
            <SectionCard title={copy.facts}>
              <FactsGrid
                items={[
                  { label: copy.client, value: project.clientName || copy.notRecorded },
                  {
                    label: copy.company,
                    value:
                      project.companyId && companyName ? (
                        <ClientName
                          companyId={project.companyId}
                          name={companyName}
                          load={fetchCompanyCard}
                          className="hover:text-[var(--accent-text)] hover:underline"
                        />
                      ) : (
                        copy.notLinked
                      ),
                  },
                  { label: copy.opportunity, value: project.opportunityName || copy.notLinked },
                ]}
              />
              <ProjectLinks project={project} locale={locale} onSave={onLinkProject} />
            </SectionCard>
            {detail.costLedger && <ProjectCosts key={project.id} projectId={project.id} initial={detail.costLedger} locale={locale} />}
            <ProjectChecklist
              projectId={project.id}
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
            />
            {detail.delivers && (
              <ProjectDelivers
                projectId={project.id}
                delivers={detail.delivers}
                locale={locale}
                onCriteriaAdded={() => setCriteriaRead((count) => count + 1)}
              />
            )}
            <ProjectChecklist
              key={`qualification-${criteriaRead}`}
              projectId={project.id}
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
            />
            <ProjectDocuments
              projectId={project.id}
              copy={{
                title: copy.documents,
                empty: copy.noDocuments,
                upload: copy.uploadDocument,
                tooLarge: copy.documentTooLarge,
                tooLargeHint: copy.documentLimit,
                failed: copy.documentFailed,
                loadFailed: copy.documentsLoadFailed,
              }}
            />
          </>
        }
      />
    </Page>
  );
}
