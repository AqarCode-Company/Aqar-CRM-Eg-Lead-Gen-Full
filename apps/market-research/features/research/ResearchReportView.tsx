'use client';
import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useI18n } from '@aqar/i18n';
import { PageHeader } from '@aqar/ui/page-header';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';
import { Button, ErrorState, LoadingState, StatusText } from '@aqar/ui/primitives';
import { SourceList } from './ResearchProjectView';
import { formatDay, researchCopy, researchError, studiedIn } from './researchCopy';
import { useResearchRecord } from './useResearchRecord';

/**
 * The project as one sheet to print or save as a PDF, the conclusion first.
 *
 * It is written from the same record the project page reads, and every finding carries how certain it
 * is and what it rests on, so an assumption never leaves here looking like a fact.
 */
export function ResearchReportView({ projectId }: { projectId: string }) {
  const { t, locale } = useI18n();
  const copy = researchCopy(locale);
  const router = useRouter();
  const { record, error, load } = useResearchRecord(projectId);
  const back = { label: copy.backToProject, onClick: () => router.push(`/research/${encodeURIComponent(projectId)}`) };

  if (error && !record) {
    return (
      <div className="crm-page-stack">
        <PageHeader title={copy.reportTitle} back={back} />
        <ErrorState message={researchError(error, locale)} onRetry={() => void load()} retryLabel={copy.retry} />
      </div>
    );
  }
  if (!record) return <LoadingState rows={6} />;

  const { project, items, findings, validations } = record;
  const of = (kind: string) => items.filter((item) => item.kind === kind);
  const studied = studiedIn(project, locale, t);
  const facts = [
    studied.market && `${copy.market}: ${studied.market}`,
    studied.place && `${copy.place}: ${studied.place}`,
    project.companyName && `${copy.company}: ${project.companyName}`,
    project.startsOn && `${copy.startsOn}: ${formatDay(project.startsOn, locale)}`,
    project.dueOn && `${copy.dueOn}: ${formatDay(project.dueOn, locale)}`,
    project.concludedAt && `${copy.concludedOn}: ${formatDay(project.concludedAt.slice(0, 10), locale)}`,
  ].filter(Boolean);

  return (
    <div className="crm-page-stack">
      <PageHeader
        title={copy.reportTitle}
        back={back}
        actions={
          <PageHeaderActions
            primary={
              <Button size="sm" onClick={() => window.print()}>
                {copy.print}
              </Button>
            }
          />
        }
      />
      <article className="proposal-paper crm-card crm-panel" aria-label={project.title}>
        <div className="crm-stack" data-space="section">
          <div className="crm-stack">
            <h2 className="text-lg font-semibold" dir="auto">
              {project.title}
            </h2>
            {project.summary && <Line>{project.summary}</Line>}
            {facts.length > 0 && <p className="text-xs text-[var(--muted-foreground)]">{facts.join(' · ')}</p>}
            {!project.concludedAt && (
              <StatusText tone="warning" wrap>
                {copy.reportDraft}
              </StatusText>
            )}
          </div>
          <Part title={copy.kinds.conclusion.title} empty={copy.nothing}>
            {of('conclusion').map((item) => (
              <li key={item.id}>
                <Line>{item.body}</Line>
                {item.note && <Line muted>{item.note}</Line>}
              </li>
            ))}
          </Part>
          <Part title={copy.kinds.objective.title} empty={copy.nothing}>
            {of('objective').map((item) => (
              <li key={item.id}>
                <Line>{`${item.body} (${copy.states[item.state] ?? item.state})`}</Line>
                {item.note && <Line muted>{item.note}</Line>}
              </li>
            ))}
          </Part>
          <Part title={copy.kinds.question.title} empty={copy.nothing}>
            {of('question').map((item) => (
              <li key={item.id}>
                <Line>{`${item.body} (${copy.states[item.state] ?? item.state})`}</Line>
                {item.note && <Line muted>{`${copy.answer}: ${item.note}`}</Line>}
              </li>
            ))}
          </Part>
          <Part title={copy.findings} empty={copy.nothing}>
            {findings.map((finding) => (
              <li key={finding.id}>
                <Line>{`${finding.body} (${copy.certainties[finding.certainty]})`}</Line>
                {finding.certainty === 'verified' && !finding.sources.length && <Line muted>{copy.sourceMissing}</Line>}
                <SourceList sources={finding.sources} />
              </li>
            ))}
          </Part>
          <Part title={copy.kinds.hypothesis.title} empty={copy.nothing}>
            {of('hypothesis').map((item) => (
              <li key={item.id}>
                <Line>{`${item.body} (${copy.states[item.state] ?? item.state})`}</Line>
                {validations
                  .filter((test) => test.hypothesisId === item.id)
                  .map((test) => (
                    <Line key={test.id} muted>{`${copy.states[test.outcome]}: ${test.note}`}</Line>
                  ))}
              </li>
            ))}
          </Part>
        </div>
      </article>
    </div>
  );
}

function Part({ title, empty, children }: { title: string; empty: string; children: ReactNode[] }) {
  return (
    <section className="crm-stack" aria-label={title}>
      <h3 className="text-sm font-semibold">{title}</h3>
      {children.length ? (
        <ul className="crm-stack" data-space="loose">
          {children}
        </ul>
      ) : (
        <Line muted>{empty}</Line>
      )}
    </section>
  );
}

function Line({ children, muted = false }: { children: string; muted?: boolean }) {
  return (
    <p className={muted ? 'break-words text-xs text-[var(--muted-foreground)]' : 'break-words text-sm'} dir="auto">
      {children}
    </p>
  );
}
