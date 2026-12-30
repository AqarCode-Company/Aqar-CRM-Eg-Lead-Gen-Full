'use client';
import { Grid } from '@aqar/ui/layout';
import { DataCard, FactsGrid, RecordItem, RecordList, SectionCard } from '@aqar/ui/workspace';
import { useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { fetchCompanyCard, fetchRecordCard } from '@aqar/api-client';
import { ClientName, RecordName } from '@aqar/ui/shell';
import { useI18n } from '@aqar/i18n';
import { useToast } from '@aqar/ui/toast';
import { PageHeader } from '@aqar/ui/page-header';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';
import { Button, ErrorState, LoadingState, StatusText } from '@aqar/ui/primitives';
import { BriefCard } from './BriefCard';
import { WebSearchCard } from './WebSearchCard';
import { ProjectDialog } from './ProjectDialog';
import { FindingDialog, ItemDialog, RemoveDialog, TestDialog } from './RecordDialogs';
import { ResearchBriefLinksPanel } from './ResearchBriefLinksPanel';
import { formatDay, researchCopy, researchError, studiedIn, toneOf } from './researchCopy';
import {
  moveProject,
  type ItemKind,
  type ResearchFinding,
  type ResearchItem,
  type ResearchStatus,
  type Transition,
} from './researchService';
import { useResearchRecord } from './useResearchRecord';

/** The moves each status offers, the one that carries the work forward first. */
const MOVES: Record<ResearchStatus, [Transition, ...Transition[]]> = {
  draft: ['start', 'archive'],
  active: ['conclude', 'archive'],
  concluded: ['reopen', 'archive'],
  archived: ['restore'],
};

type Open =
  | { on: 'project' }
  | { on: 'item'; kind: ItemKind; item: ResearchItem | null }
  | { on: 'finding'; finding: ResearchFinding | null }
  | { on: 'test'; hypothesis: ResearchItem }
  | { on: 'remove'; what: 'item' | 'finding'; id: string; body: string };

/** One research project: what it asks, what it found, what was tested, and what it concluded. */
export function ResearchProjectView({ projectId }: { projectId: string }) {
  const { t, locale } = useI18n();
  const copy = researchCopy(locale);
  const router = useRouter();
  const { showToast } = useToast();
  const { record, error, load } = useResearchRecord(projectId);
  const [open, setOpen] = useState<Open | null>(null);
  const [moving, setMoving] = useState(false);

  if (error && !record) {
    return (
      <div className="crm-page-stack">
        <PageHeader title={copy.title} back={{ label: copy.back, onClick: () => router.push('/research') }} />
        <ErrorState message={researchError(error, locale)} onRetry={() => void load()} retryLabel={copy.retry} />
      </div>
    );
  }
  if (!record) return <LoadingState rows={6} />;

  const { project, items, findings, validations } = record;
  const studied = studiedIn(project, locale, t);
  const editable = project.status === 'draft' || project.status === 'active';
  const questions = items.filter((item) => item.kind === 'question');
  const wordingOf = (id: string | null) => questions.find((question) => question.id === id)?.body;
  const dialog = {
    projectId,
    onClose: () => setOpen(null),
    onSaved: () => {
      setOpen(null);
      void load();
    },
  };

  const move = async (transition: Transition) => {
    setMoving(true);
    try {
      await moveProject(projectId, transition);
      showToast(copy.moved, 'success');
    } catch (err) {
      showToast(researchError(err, locale), 'error');
    }
    // A refusal can mean the project moved elsewhere, so the page is read again either way.
    await load();
    setMoving(false);
  };

  const [forward, ...others] = MOVES[project.status];
  const rowActions = (edit: () => void, what: 'item' | 'finding', entry: { id: string; body: string }) =>
    editable && (
      <>
        <Button size="sm" variant="ghost" aria-label={`${copy.editItem}: ${entry.body}`} onClick={edit}>
          {copy.editItem}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label={`${copy.remove}: ${entry.body}`}
          onClick={() => setOpen({ on: 'remove', what, id: entry.id, body: entry.body })}
        >
          {copy.remove}
        </Button>
      </>
    );

  const itemSection = (kind: ItemKind) => {
    const rows = items.filter((item) => item.kind === kind);
    return (
      <Section
        title={copy.kinds[kind].title}
        hint={copy.kinds[kind].hint}
        empty={rows.length ? null : copy.itemsMissing}
        add={
          editable
            ? { label: `${copy.add}: ${copy.kinds[kind].one}`, run: () => setOpen({ on: 'item', kind, item: null }) }
            : null
        }
      >
        {rows.map((item) => {
          const tests = validations.filter((test) => test.hypothesisId === item.id);
          return (
            <Entry
              key={item.id}
              body={item.body}
              status={
                kind === 'conclusion' ? null : (
                  <StatusText tone={toneOf(item.state)}>{copy.states[item.state] ?? item.state}</StatusText>
                )
              }
              actions={
                <>
                  {kind === 'hypothesis' && editable && (
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`${copy.test}: ${item.body}`}
                      onClick={() => setOpen({ on: 'test', hypothesis: item })}
                    >
                      {copy.test}
                    </Button>
                  )}
                  {rowActions(() => setOpen({ on: 'item', kind, item }), 'item', item)}
                </>
              }
            >
              {item.note && <Muted>{item.note}</Muted>}
              {tests.map((test) => (
                <Muted key={test.id}>{`${copy.states[test.outcome]}: ${test.note}`}</Muted>
              ))}
            </Entry>
          );
        })}
      </Section>
    );
  };

  return (
    <div className="crm-page-stack">
      <PageHeader
        title={project.title}
        subtitle={project.summary || undefined}
        back={{ label: copy.back, onClick: () => router.push('/research') }}
        badge={<StatusText tone={toneOf(project.status)}>{copy.statuses[project.status]}</StatusText>}
        actions={
          <PageHeaderActions
            primary={
              <Button size="sm" loading={moving} onClick={() => void move(forward)}>
                {copy.transitions[forward]}
              </Button>
            }
            secondary={
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => router.push(`/research/${encodeURIComponent(projectId)}/report`)}
                >
                  {copy.report}
                </Button>
                {editable && (
                  <Button variant="secondary" size="sm" onClick={() => setOpen({ on: 'project' })}>
                    {copy.edit}
                  </Button>
                )}
                {others.map((transition) => (
                  <Button
                    key={transition}
                    variant="ghost"
                    size="sm"
                    disabled={moving}
                    onClick={() => void move(transition)}
                  >
                    {copy.transitions[transition]}
                  </Button>
                ))}
              </>
            }
          />
        }
      />
      {!editable && (
        <StatusText tone="info" wrap>
          {project.status === 'archived' ? copy.archivedNote : copy.closedNote}
        </StatusText>
      )}
      {(studied.market ||
        studied.place ||
        project.companyName ||
        project.ideaTitle ||
        project.startsOn ||
        project.dueOn ||
        project.concludedAt) && (
        <SectionCard>
          <FactsGrid
            items={(
              [
                [copy.market, studied.market],
                [copy.place, studied.place],
                [
                  copy.company,
                  project.companyId && project.companyName && (
                    <ClientName
                      companyId={project.companyId}
                      name={project.companyName}
                      load={fetchCompanyCard}
                      className="hover:text-[var(--accent-text)] hover:underline"
                    />
                  ),
                ],
                [
                  copy.idea,
                  project.ideaId && project.ideaTitle && (
                    <RecordName
                      kind="idea"
                      id={project.ideaId}
                      name={project.ideaTitle}
                      load={fetchRecordCard}
                      className="hover:text-[var(--accent-text)] hover:underline"
                    />
                  ),
                ],
                [copy.startsOn, project.startsOn && formatDay(project.startsOn, locale)],
                [copy.dueOn, project.dueOn && formatDay(project.dueOn, locale)],
                [copy.concludedOn, project.concludedAt && formatDay(project.concludedAt.slice(0, 10), locale)],
              ] as const
            )
              .filter(([, value]) => value)
              .map(([label, value]) => ({ label, value }))}
          />
        </SectionCard>
      )}
      <ResearchBriefLinksPanel projectId={projectId} findings={findings} locale={locale} />
      {(project.market || project.place) && <BriefCard market={project.market ?? ''} place={project.place ?? ''} />}
      {project.market && <WebSearchCard market={project.market} place={project.place ?? ''} editable={editable} />}

      <Grid columns={2}>
        {itemSection('objective')}
        {itemSection('question')}
      </Grid>
      {itemSection('hypothesis')}
      <Section
        title={copy.findings}
        hint={copy.findingsHint}
        empty={findings.length ? null : copy.itemsMissing}
        add={
          editable
            ? { label: `${copy.add}: ${copy.findingText}`, run: () => setOpen({ on: 'finding', finding: null }) }
            : null
        }
      >
        {findings.map((finding) => (
          <Entry
            key={finding.id}
            body={finding.body}
            status={<StatusText tone={toneOf(finding.certainty)}>{copy.certainties[finding.certainty]}</StatusText>}
            actions={rowActions(() => setOpen({ on: 'finding', finding }), 'finding', finding)}
          >
            {wordingOf(finding.questionId) && <Muted>{`${copy.question}: ${wordingOf(finding.questionId)}`}</Muted>}
            {finding.certainty === 'verified' && !finding.sources.length && (
              <StatusText tone="warning" wrap>
                {copy.sourceMissing}
              </StatusText>
            )}
            <SourceList sources={finding.sources} />
          </Entry>
        ))}
      </Section>
      {itemSection('conclusion')}

      {open?.on === 'project' && <ProjectDialog project={project} onClose={dialog.onClose} onSaved={dialog.onSaved} />}
      {open?.on === 'item' && <ItemDialog {...dialog} kind={open.kind} item={open.item} />}
      {open?.on === 'finding' && <FindingDialog {...dialog} finding={open.finding} questions={questions} />}
      {open?.on === 'test' && <TestDialog {...dialog} hypothesis={open.hypothesis} findings={findings} />}
      {open?.on === 'remove' && <RemoveDialog {...dialog} id={open.id} what={open.what} body={open.body} />}
    </div>
  );
}

function Section({
  title,
  hint,
  empty,
  add,
  children,
}: {
  title: string;
  hint: string;
  empty: string | null;
  add: { label: string; run: () => void } | null;
  children: ReactNode;
}) {
  return (
    <DataCard
      title={title}
      description={hint}
      flush={!empty}
      actions={
        add && (
          <Button size="sm" variant="secondary" onClick={add.run}>
            {add.label}
          </Button>
        )
      }
    >
      {empty ? <Muted>{empty}</Muted> : <RecordList>{children}</RecordList>}
    </DataCard>
  );
}

function Entry({
  body,
  status,
  actions,
  children,
}: {
  body: string;
  status: ReactNode;
  actions: ReactNode;
  children: ReactNode;
}) {
  return (
    <RecordItem title={<span dir="auto">{body}</span>} status={status} actions={actions}>
      {children}
    </RecordItem>
  );
}

function Muted({ children }: { children: ReactNode }) {
  return (
    <p className="break-words text-xs text-[var(--muted-foreground)]" dir="auto">
      {children}
    </p>
  );
}

/** The sources a finding cites, by name, each opening the page it was read from. */
export function SourceList({ sources }: { sources: ResearchFinding['sources'] }) {
  if (!sources.length) return null;
  return (
    <ul className="crm-row">
      {sources.map((source) => (
        <li key={source.id}>
          {/^https?:\/\//i.test(source.url) ? (
            <a href={source.url} target="_blank" rel="noreferrer" className="break-words text-xs underline" dir="auto">
              {source.title || source.url}
            </a>
          ) : (
            <span className="break-words text-xs" dir="auto">
              {source.title}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
