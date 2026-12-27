'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Layers, Plus } from 'lucide-react';
import type { Locale } from '@aqar/i18n';
import { matchesNormalizedQuery } from '@aqar/shared-utils';
import { DataPagination } from '@aqar/ui/data-workspace';
import { Page } from '@aqar/ui/layout';
import { Button, EmptyState, FormField, Input, SearchInput, Select, StatusText, Textarea } from '@aqar/ui/primitives';
import { DataCard, FilterCard, FormDialog, RecordItem, RecordList, SummaryCard, SummaryGrid, usePagedList } from '@aqar/ui/workspace';
import { briefStatusLabel, briefStatusTone, briefStatusOptions } from './solutionLabels';
import type { SolutionSummary } from './solutionService';

/**
 * The workspace's solutions: where they stand, the list, and the dialog that starts a new one.
 *
 * One solution is opened at `/solutions/[id]`, which is where its brief, its requirements and its
 * risks are edited. The link is a real URL rather than a state change, so a solution can be sent to
 * a colleague, bookmarked, and reloaded without the list having to be walked again.
 */
export function SolutionsView({
  solutions,
  locale,
  onCreate,
}: {
  solutions: SolutionSummary[];
  locale: Locale;
  onCreate: (input: { title: string; problem: string }) => Promise<void>;
}) {
  const copy = COPY[locale];
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState<'recent' | 'title'>('recent');

  const shown = solutions
    .filter((solution) => !status || solution.status === status)
    .filter((solution) => matchesNormalizedQuery([solution.title, solution.problem].join(' '), search))
    .sort((a, b) =>
      sort === 'title' ? a.title.localeCompare(b.title, locale) : (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''),
    );
  const { rows, pagination } = usePagedList(shown, 15, `${search}|${status}|${sort}`);
  const newSolution = (
    <Button type="button" size="sm" onClick={() => setCreating(true)}>
      <Plus className="size-4" aria-hidden="true" />
      {copy.newSolution}
    </Button>
  );

  return (
    <Page title={copy.title} subtitle={copy.subtitle} meta={copy.count(solutions.length)} actions={newSolution}>
      {solutions.length > 0 && (
        <SummaryGrid label={copy.summary}>
          {briefStatusOptions(locale).map((option) => (
            <SummaryCard
              key={option.value}
              label={option.label}
              value={solutions.filter((solution) => solution.status === option.value).length}
              pressed={status === option.value}
              onClick={() => setStatus((held) => (held === option.value ? '' : option.value))}
            />
          ))}
        </SummaryGrid>
      )}

      {solutions.length > 0 && (
        <FilterCard search={<SearchInput value={search} onChange={setSearch} placeholder={copy.search} />}>
          <Select value={status} onChange={(event) => setStatus(event.target.value)} aria-label={copy.statusFilter}>
            <option value="">{copy.allStatuses}</option>
            {briefStatusOptions(locale).map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <Select value={sort} onChange={(event) => setSort(event.target.value as 'recent' | 'title')} aria-label={copy.sort}>
            <option value="recent">{copy.sortRecent}</option>
            <option value="title">{copy.sortTitle}</option>
          </Select>
        </FilterCard>
      )}

      <DataCard
        empty={
          solutions.length === 0 ? (
            <EmptyState icon={Layers} headingLevel={2} title={copy.empty} action={newSolution} />
          ) : shown.length === 0 ? (
            <EmptyState icon={Layers} headingLevel={2} title={copy.noMatch} />
          ) : null
        }
      >
        <RecordList label={copy.heading}>
          {rows.map((solution) => (
            <RecordItem
              key={solution.id}
              title={
                <Link href={`/solutions/${solution.id}`} dir="auto">
                  {solution.title}
                </Link>
              }
              detail={copy.counts(solution.requirementCount ?? 0, solution.riskCount ?? 0)}
              status={<StatusText tone={briefStatusTone(solution.status)}>{briefStatusLabel(solution.status, locale)}</StatusText>}
            />
          ))}
        </RecordList>
      </DataCard>

      {shown.length > 0 && <DataPagination {...pagination} locale={locale} />}

      {creating && <NewSolutionDialog locale={locale} onClose={() => setCreating(false)} onCreate={onCreate} />}
    </Page>
  );
}

function NewSolutionDialog({
  locale,
  onClose,
  onCreate,
}: {
  locale: Locale;
  onClose: () => void;
  onCreate: (input: { title: string; problem: string }) => Promise<void>;
}) {
  const copy = COPY[locale];
  const [title, setTitle] = useState('');
  const [problem, setProblem] = useState('');
  return (
    <FormDialog
      open
      onClose={onClose}
      title={copy.newSolution}
      submitLabel={copy.create}
      onSubmit={() => onCreate({ title: title.trim(), problem: problem.trim() })}
    >
      <FormField label={copy.titleField} required>
        <Input required autoFocus maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
      </FormField>
      <FormField label={copy.problemField}>
        <Textarea rows={4} maxLength={4000} value={problem} onChange={(event) => setProblem(event.target.value)} />
      </FormField>
    </FormDialog>
  );
}

const COPY = {
  en: {
    title: 'Solutions',
    subtitle: 'Each solution carries its brief, its requirements and its risks.',
    count: (total: number) => `${total} solutions`,
    newSolution: 'New solution',
    titleField: 'Solution title',
    problemField: 'The problem it answers',
    create: 'Create solution',
    heading: 'Solutions in this workspace',
    empty: 'No solution yet.',
    noMatch: 'No solution matches these filters.',
    summary: 'Solutions by status',
    search: 'Search by title or problem',
    statusFilter: 'Status',
    allStatuses: 'All statuses',
    sort: 'Sort by',
    sortRecent: 'Latest update',
    sortTitle: 'Title',
    counts: (requirements: number, risks: number) =>
      `${requirements} ${requirements === 1 ? 'requirement' : 'requirements'} · ${risks} ${risks === 1 ? 'risk' : 'risks'}`,
  },
  ar: {
    title: 'الحلول',
    subtitle: 'كل حل بموجزه ومتطلباته ومخاطره في شاشة واحدة.',
    count: (total: number) => `${total} حل`,
    newSolution: 'حل جديد',
    titleField: 'عنوان الحل',
    problemField: 'المشكلة اللي بيحلها',
    create: 'أنشئ الحل',
    heading: 'الحلول في مساحة العمل',
    empty: 'مفيش حل لسه.',
    noMatch: 'مفيش حل مطابق للفلاتر دي.',
    summary: 'الحلول حسب الحالة',
    search: 'ابحث بالعنوان أو المشكلة',
    statusFilter: 'الحالة',
    allStatuses: 'كل الحالات',
    sort: 'ترتيب حسب',
    sortRecent: 'آخر تحديث',
    sortTitle: 'العنوان',
    counts: (requirements: number, risks: number) => `${requirements} متطلب · ${risks} خطر`,
  },
} as const;
