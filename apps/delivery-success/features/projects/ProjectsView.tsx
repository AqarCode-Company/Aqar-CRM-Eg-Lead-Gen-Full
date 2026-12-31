'use client';
import { useState } from 'react';
import { FolderKanban, Plus } from 'lucide-react';
import type { Locale } from '@aqar/i18n';
import { fetchCompanyCard } from '@aqar/api-client';
import { ClientName } from '@aqar/ui/shell';
import { setScope, useScope } from '@aqar/ui/shell/scope';
import { matchesNormalizedQuery } from '@aqar/shared-utils';
import { DataPagination } from '@aqar/ui/data-workspace';
import { Page } from '@aqar/ui/layout';
import { Button, EmptyState, FormField, Input, SearchInput, Select, StatusText } from '@aqar/ui/primitives';
import {
  DataCard,
  FilterCard,
  FormDialog,
  RecordItem,
  RecordList,
  SummaryCard,
  SummaryGrid,
  usePagedList,
} from '@aqar/ui/workspace';
import {
  projectHealthLabel,
  projectHealthOptions,
  projectHealthTone,
  projectCompanyName,
  projectStatusLabel,
  projectStatusOptions,
  projectStatusTone,
} from './projectLabels';
import { PROJECT_COPY } from './projectCopy';
import type { DeliveryProject } from './projectService';
import { dayText } from './ProjectRecord';
import { WonOpportunities } from './WonOpportunities';

type Sort = 'recent' | 'due' | 'name';

/** The workspace's delivery projects: where they stand, the list, and the dialog that starts one. */
export function ProjectsView({
  projects,
  locale,
  onOpenProject,
  onCreateProject,
}: {
  projects: DeliveryProject[];
  locale: Locale;
  onOpenProject: (id: string) => void;
  /** Rejects with the reason when the project was refused, so the dialog keeps what was typed. */
  onCreateProject: (input: { name: string; clientName: string } | { opportunityId: string }) => Promise<void>;
}) {
  const copy = PROJECT_COPY[locale];
  const companyName = (project: DeliveryProject) => projectCompanyName(project, locale);
  const scope = useScope();
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [health, setHealth] = useState('');
  const [sort, setSort] = useState<Sort>('recent');

  const shown = projects
    .filter((project) => (!status || project.status === status) && (!health || project.health === health))
    .filter((project) =>
      matchesNormalizedQuery([project.name, project.clientName, companyName(project) ?? ''].join(' '), search),
    )
    .sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name, locale);
      // A project with no due date comes after every one that has a day to meet.
      if (sort === 'due') return (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999');
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  const { rows, pagination } = usePagedList(shown, 15, `${search}|${status}|${health}|${sort}`);
  const newProject = (
    <Button type="button" size="sm" onClick={() => setCreating(true)}>
      <Plus className="size-4" aria-hidden="true" />
      {copy.newProject}
    </Button>
  );

  return (
    <Page title={copy.title} subtitle={copy.subtitle} meta={copy.count(projects.length)} actions={newProject}>
      {projects.length > 0 && (
        <>
          <SummaryGrid label={copy.summary}>
            {projectStatusOptions(locale).map((option) => (
              <SummaryCard
                key={option.value}
                label={option.label}
                value={projects.filter((project) => project.status === option.value).length}
                pressed={status === option.value}
                onClick={() => setStatus((held) => (held === option.value ? '' : option.value))}
              />
            ))}
          </SummaryGrid>
          <FilterCard search={<SearchInput value={search} onChange={setSearch} placeholder={copy.search} />}>
            <Select value={status} onValueChange={setStatus} aria-label={copy.statusFilter}>
              <option value="">{copy.allStatuses}</option>
              {projectStatusOptions(locale).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            <Select value={health} onValueChange={setHealth} aria-label={copy.healthFilter}>
              <option value="">{copy.allHealth}</option>
              {projectHealthOptions(locale).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
            <Select value={sort} onValueChange={(value) => setSort(value as Sort)} aria-label={copy.sort}>
              <option value="recent">{copy.sortRecent}</option>
              <option value="due">{copy.sortDue}</option>
              <option value="name">{copy.sortName}</option>
            </Select>
          </FilterCard>
        </>
      )}

      <DataCard
        empty={
          projects.length === 0 && (scope.market || scope.place) ? (
            <EmptyState
              icon={FolderKanban}
              headingLevel={2}
              title={copy.noProjectsHere}
              action={
                <Button variant="secondary" size="sm" onClick={() => setScope({ market: '', place: '' })}>
                  {copy.showEverywhere}
                </Button>
              }
            />
          ) : projects.length === 0 ? (
            <EmptyState icon={FolderKanban} headingLevel={2} title={copy.noProjects} action={newProject} />
          ) : shown.length === 0 ? (
            <EmptyState icon={FolderKanban} headingLevel={2} title={copy.noMatch} />
          ) : null
        }
      >
        <RecordList label={copy.projectsHeading}>
          {rows.map((project) => (
            <RecordItem
              key={project.id}
              title={<span dir="auto">{project.name}</span>}
              detail={
                <>
                  {project.companyId && companyName(project) ? (
                    <ClientName
                      companyId={project.companyId}
                      name={companyName(project)!}
                      load={fetchCompanyCard}
                      className="hover:text-[var(--accent-text)] hover:underline"
                    />
                  ) : (
                    <span dir="auto">{project.clientName || copy.notRecorded}</span>
                  )}
                  {project.dueAt && ` · ${copy.dueOn} ${dayText(project.dueAt, locale)}`}
                </>
              }
              status={
                <>
                  <StatusText tone={projectStatusTone(project.status)}>
                    {projectStatusLabel(project.status, locale)}
                  </StatusText>
                  <StatusText tone={projectHealthTone(project.health)}>
                    {projectHealthLabel(project.health, locale)}
                  </StatusText>
                </>
              }
              actions={
                <Button type="button" variant="secondary" size="sm" onClick={() => onOpenProject(project.id)}>
                  {copy.open}
                </Button>
              }
            />
          ))}
        </RecordList>
      </DataCard>

      {shown.length > 0 && <DataPagination {...pagination} locale={locale} />}

      {creating && <NewProjectDialog locale={locale} onClose={() => setCreating(false)} onCreate={onCreateProject} />}
    </Page>
  );
}

function NewProjectDialog({
  locale,
  onClose,
  onCreate,
}: {
  locale: Locale;
  onClose: () => void;
  onCreate: (input: { name: string; clientName: string } | { opportunityId: string }) => Promise<void>;
}) {
  const copy = PROJECT_COPY[locale];
  const [name, setName] = useState('');
  const [clientName, setClientName] = useState('');
  return (
    <FormDialog
      open
      onClose={onClose}
      title={copy.newProject}
      submitLabel={copy.create}
      onSubmit={() => onCreate({ name: name.trim(), clientName: clientName.trim() })}
    >
      <WonOpportunities
        locale={locale}
        onStart={async (opportunityId) => {
          await onCreate({ opportunityId });
          onClose();
        }}
      />
      <p className="crm-card-heading-note">{copy.orByName}</p>
      <FormField label={copy.nameField} required>
        <Input required value={name} onChange={(event) => setName(event.target.value)} />
      </FormField>
      <FormField label={copy.clientField}>
        <Input value={clientName} onChange={(event) => setClientName(event.target.value)} />
      </FormField>
    </FormDialog>
  );
}
