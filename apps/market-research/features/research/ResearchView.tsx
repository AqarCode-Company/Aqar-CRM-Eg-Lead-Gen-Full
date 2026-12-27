'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FlaskConical } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { createRequestSequenceGuard } from '@aqar/shared-utils';
import { formatNumber } from '@aqar/ui/formatting';
import { PageHeader } from '@aqar/ui/page-header';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';
import { useScope } from '@aqar/ui/shell/scope';
import { Button, Card, EmptyState, ErrorState, LoadingState, SearchInput, Select, StatusText } from '@aqar/ui/primitives';
import { ProjectDialog } from './ProjectDialog';
import { formatDay, researchCopy, researchError, studiedIn, toneOf } from './researchCopy';
import { listProjects, type ResearchProject, type ResearchStatus } from './researchService';

const STATUSES: ResearchStatus[] = ['draft', 'active', 'concluded', 'archived'];
/** The page the list starts with, and the most the API returns in one. */
const PAGE = 50;
const MAX = 200;

/** The research projects of the market and place in the header, newest change first. */
export function ResearchView() {
  const { t, locale } = useI18n();
  const scope = useScope();
  const copy = researchCopy(locale);
  const router = useRouter();
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState({ search: '', status: '', limit: PAGE });
  const [page, setPage] = useState<{ projects: ResearchProject[]; hasMore: boolean } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  const [creating, setCreating] = useState(false);
  const guard = useMemo(() => createRequestSequenceGuard(), []);

  // One request for the word that was typed, not one per letter.
  useEffect(() => {
    const timer = setTimeout(() => {
      const search = searchInput.trim();
      setQuery((held) => (held.search === search ? held : { ...held, search, limit: PAGE }));
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const request = guard.begin();
    setError(null);
    listProjects({ ...query, ...scope })
      .then((next) => {
        if (guard.isCurrent(request)) setPage(next);
      })
      .catch((err) => {
        if (guard.isCurrent(request)) setError(err);
      });
  }, [query, scope, reload, guard]);

  const filtered = Boolean(query.search || query.status || scope.market || scope.place);
  const facts = (project: ResearchProject) => {
    const studied = studiedIn(project, locale, t);
    return [
      studied.market && `${copy.market}: ${studied.market}`,
      studied.place && `${copy.place}: ${studied.place}`,
      project.companyName && `${copy.company}: ${project.companyName}`,
      project.dueOn && `${copy.dueOn}: ${formatDay(project.dueOn, locale)}`,
    ]
      .filter(Boolean)
      .join(' · ');
  };
  return (
    <div className="crm-page-stack">
      <PageHeader
        title={copy.title}
        subtitle={copy.subtitle}
        actions={<PageHeaderActions primary={<Button onClick={() => setCreating(true)}>{copy.create}</Button>} />}
      />
      <Card className="crm-panel">
        <div className="crm-filter-grid">
          <SearchInput value={searchInput} onChange={setSearchInput} placeholder={copy.search} className="crm-filter-search" />
          <Select
            aria-label={copy.statusLabel}
            value={query.status}
            onChange={(event) => setQuery((held) => ({ ...held, status: event.target.value, limit: PAGE }))}
            className="h-9"
          >
            <option value="">{copy.allStatuses}</option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {copy.statuses[status]}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {error ? (
        <ErrorState message={researchError(error, locale)} onRetry={() => setReload((count) => count + 1)} retryLabel={copy.retry} />
      ) : !page ? (
        <LoadingState rows={5} />
      ) : page.projects.length === 0 ? (
        <Card className="crm-panel">
          <EmptyState
            icon={FlaskConical}
            title={filtered ? copy.noMatchTitle : copy.emptyTitle}
            description={filtered ? copy.noMatchBody : copy.emptyBody}
            headingLevel={2}
          />
        </Card>
      ) : (
        <ul className="crm-stack">
          {page.projects.map((project) => (
            <li key={project.id}>
              <Card className="crm-panel">
                <div className="crm-stack" data-space="tight">
                  <div className="crm-row" data-justify="between">
                    <Link href={`/research/${encodeURIComponent(project.id)}`} className="text-sm font-semibold" dir="auto">
                      {project.title}
                    </Link>
                    <StatusText tone={toneOf(project.status)}>{copy.statuses[project.status]}</StatusText>
                  </div>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    {copy.counts(
                      formatNumber(project.questionCount),
                      formatNumber(project.openQuestionCount),
                      formatNumber(project.findingCount),
                    )}
                  </p>
                  {facts(project) && <p className="text-xs text-[var(--muted-foreground)]">{facts(project)}</p>}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {!error && page?.hasMore && query.limit < MAX && (
        <Button variant="secondary" onClick={() => setQuery((held) => ({ ...held, limit: Math.min(held.limit + PAGE, MAX) }))}>
          {copy.showMore}
        </Button>
      )}
      {creating && (
        <ProjectDialog
          project={null}
          onClose={() => setCreating(false)}
          onSaved={(id) => router.push(`/research/${encodeURIComponent(id)}`)}
        />
      )}
    </div>
  );
}
