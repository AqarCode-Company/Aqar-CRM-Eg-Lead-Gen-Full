'use client';
import { DataCard, FilterCard, LoadMoreCard, RecordItem, RecordList } from '@aqar/ui/workspace';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { fetchCompanyCard } from '@aqar/api-client';
import { ClientName } from '@aqar/ui/shell';
import { FlaskConical, Plus } from 'lucide-react';
import { useI18n } from '@aqar/i18n';
import { createRequestSequenceGuard } from '@aqar/shared-utils';
import { formatNumber } from '@aqar/ui/formatting';
import { PageHeader } from '@aqar/ui/page-header';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';
import { useScope } from '@aqar/ui/shell/scope';
import { Button, EmptyState, SearchInput, Select, StatusText } from '@aqar/ui/primitives';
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
  const [fromIdea, setFromIdea] = useState('');
  const guard = useMemo(() => createRequestSequenceGuard(), []);

  // An idea's page links here with `?idea=`, to start a study from it.
  useEffect(() => {
    const url = new URL(window.location.href);
    const idea = url.searchParams.get('idea');
    if (!idea) return;
    setFromIdea(idea);
    setCreating(true);
    url.searchParams.delete('idea');
    window.history.replaceState(window.history.state, '', url);
  }, []);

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
  return (
    <div className="crm-page-stack">
      <PageHeader
        title={copy.title}
        subtitle={copy.subtitle}
        actions={
          <PageHeaderActions
            primary={
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus className="h-4 w-4" />
                {copy.create}
              </Button>
            }
          />
        }
      />
      <FilterCard search={<SearchInput value={searchInput} onChange={setSearchInput} placeholder={copy.search} />}>
        <Select
          aria-label={copy.statusLabel}
          value={query.status}
          onChange={(event) => setQuery((held) => ({ ...held, status: event.target.value, limit: PAGE }))}
        >
          <option value="">{copy.allStatuses}</option>
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {copy.statuses[status]}
            </option>
          ))}
        </Select>
      </FilterCard>

      <DataCard
        loading={!page}
        loadingRows={5}
        error={error ? researchError(error, locale) : null}
        onRetry={() => setReload((count) => count + 1)}
        empty={
          page?.projects.length === 0 ? (
            <EmptyState
              icon={FlaskConical}
              title={filtered ? copy.noMatchTitle : copy.emptyTitle}
              description={filtered ? copy.noMatchBody : copy.emptyBody}
              headingLevel={2}
            />
          ) : null
        }
      >
        <RecordList label={copy.title}>
          {page?.projects.map((project) => {
            const studied = studiedIn(project, locale, t);
            return (
              <RecordItem
                key={project.id}
                title={
                  <Link href={`/research/${encodeURIComponent(project.id)}`} dir="auto">
                    {project.title}
                  </Link>
                }
                detail={
                  <>
                    <p>
                      {copy.counts(
                        formatNumber(project.questionCount),
                        formatNumber(project.openQuestionCount),
                        formatNumber(project.findingCount),
                      )}
                    </p>
                    <p>
                      {[
                        studied.market && `${copy.market}: ${studied.market}`,
                        studied.place && `${copy.place}: ${studied.place}`,
                        project.dueOn && `${copy.dueOn}: ${formatDay(project.dueOn, locale)}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {project.companyId && project.companyName && (
                      <p>
                        {copy.company}:{' '}
                        <ClientName
                          companyId={project.companyId}
                          name={project.companyName}
                          load={fetchCompanyCard}
                          className="hover:text-[var(--accent-text)] hover:underline"
                        />
                      </p>
                    )}
                  </>
                }
                status={<StatusText tone={toneOf(project.status)}>{copy.statuses[project.status]}</StatusText>}
              />
            );
          })}
        </RecordList>
      </DataCard>
      {!error && page && page.projects.length > 0 && (
        <LoadMoreCard
          shown={page.projects.length}
          hasMore={page.hasMore && query.limit < MAX}
          onMore={() => setQuery((held) => ({ ...held, limit: Math.min(held.limit + PAGE, MAX) }))}
          label={copy.showMore}
        />
      )}
      {creating && (
        <ProjectDialog
          project={null}
          startFrom={fromIdea}
          onClose={() => {
            setCreating(false);
            setFromIdea('');
          }}
          onSaved={(id) => router.push(`/research/${encodeURIComponent(id)}`)}
        />
      )}
    </div>
  );
}
