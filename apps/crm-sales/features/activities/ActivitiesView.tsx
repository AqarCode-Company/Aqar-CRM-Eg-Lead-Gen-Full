import React, { useEffect, useMemo, useState } from 'react';
import { fetchCompanyCard } from '@aqar/api-client';
import { ClientName } from '@aqar/ui/shell';
import { FormRows, Page, PanelCard, RecordRow, Row, Stack } from '@aqar/ui/layout';
import { Form } from '@aqar/ui/form';
import {
  CalendarClock,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useScope } from '@aqar/ui/shell/scope';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { createAbortableRequestController, createRequestSequenceGuard } from '@aqar/shared-utils';
import { formatDateOnly, formatDateTime, formatNumber } from '@aqar/ui/formatting';
import { matchesNormalizedQuery } from '@aqar/shared-utils';
import { completeFollowUpAndScheduleNext, listActivities, listOpenFollowUps } from '../crm/crmService';
import type { Activity, ActivityType } from '../crm/types';
import { useToast } from '@aqar/ui/toast';
import {
  ActiveFilterBar,
  ActiveFilterItem,
  DataPagination,
  SortDir,
} from '@aqar/ui/data-workspace';
import {
  Button,
  Card,
  DatePicker,
  Dialog,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  LoadingState,
  SearchInput,
  SegmentedControl,
  Select,
  StatusText,
  Textarea,
} from '@aqar/ui/primitives';
import { PageHeader } from '@aqar/ui/page-header';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';
import { FollowupsCard } from './FollowupsCard';
import { dateTimeInTimezoneToUtc, startOfDayInTimezone } from './timezone';
import { PageHeaderBadge } from '@aqar/ui/page-header-badge';

interface ActivitiesViewProps {
  mode: 'activities' | 'follow-ups';
  timezone: string;
  onSelectCompany: (companyId: string) => void;
  onDataChanged: () => void;
  refreshTick: number;
}

type FollowUpBucket = 'overdue' | 'today' | 'tomorrow' | 'week';
type ActivitySortField = 'occurredAt' | 'dueAt' | 'companyName';

const ACTIVITY_TYPES: ActivityType[] = [
  'call',
  'whatsapp',
  'email',
  'meeting',
  'visit',
  'note',
  'task',
  'stage_change',
];

export function ActivitiesView({
  mode,
  timezone,
  onSelectCompany,
  onDataChanged,
  refreshTick,
}: ActivitiesViewProps) {
  const { user } = useAuth();
  const scope = useScope();
  const { t, locale } = useI18n();
  const { showToast } = useToast();

  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bucket, setBucket] = useState<FollowUpBucket>('today');

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<ActivityType | ''>('');
  const [statusFilter, setStatusFilter] = useState<'' | 'open' | 'completed'>('');
  const [sortBy, setSortBy] = useState<ActivitySortField>(
    mode === 'follow-ups' ? 'dueAt' : 'occurredAt',
  );
  const [sortDir, setSortDir] = useState<SortDir>(mode === 'follow-ups' ? 'asc' : 'desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [completing, setCompleting] = useState<Activity | null>(null);
  const [outcome, setOutcome] = useState('');
  const [nextSummary, setNextSummary] = useState('');
  const [nextDue, setNextDue] = useState('');
  const [nextType, setNextType] = useState<Activity['type']>('call');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSortBy(mode === 'follow-ups' ? 'dueAt' : 'occurredAt');
    setSortDir(mode === 'follow-ups' ? 'asc' : 'desc');
    setPage(1);
  }, [mode]);

  const [requestGuard] = useState(createRequestSequenceGuard);
  const [requestAbort] = useState(createAbortableRequestController);

  const load = async () => {
    const signal = requestAbort.begin();
    if (!user) {
      setActivities([]);
      setError(null);
      setLoading(false);
      return;
    }
    const requestId = requestGuard.begin();
    setLoading(true);
    setError(null);
    try {
      const items =
        mode === 'follow-ups'
          ? await listOpenFollowUps(user.uid, startOfDayInTimezone(new Date(), timezone, 7), 1000, signal, scope)
          : await listActivities(user.uid, 500, signal, scope);
      if (!requestGuard.isCurrent(requestId)) return;
      setActivities(items);
    } catch (err) {
      if (requestGuard.isCurrent(requestId)) setError(formatAppError(err, locale));
    } finally {
      if (requestGuard.isCurrent(requestId)) setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    return () => {
      requestAbort.abort();
      requestGuard.invalidate();
    };
  }, [user?.uid, refreshTick, mode, timezone, scope.market, scope.place]);

  const followUpsByBucket = useMemo(() => {
    const now = new Date();
    const startToday = startOfDayInTimezone(now, timezone);
    const startTomorrow = startOfDayInTimezone(now, timezone, 1);
    const startAfterTomorrow = startOfDayInTimezone(now, timezone, 2);
    const startNextWeek = startOfDayInTimezone(now, timezone, 7);
    const endToday = new Date(startTomorrow.getTime() - 1);
    const endTomorrow = new Date(startAfterTomorrow.getTime() - 1);
    const endWeek = new Date(startNextWeek.getTime() - 1);

    const pending = activities.filter((a) => !a.isCompleted && a.dueAt !== null);

    return {
      overdue: pending.filter((a) => a.dueAt! < startToday),
      today: pending.filter((a) => a.dueAt! >= startToday && a.dueAt! <= endToday),
      tomorrow: pending.filter((a) => a.dueAt! >= startTomorrow && a.dueAt! <= endTomorrow),
      week: pending.filter((a) => a.dueAt! >= startToday && a.dueAt! <= endWeek),
    };
  }, [activities, timezone]);

  const baseList = mode === 'follow-ups' ? followUpsByBucket[bucket] : activities;

  const filteredSorted = useMemo(() => {
    const filtered = baseList.filter((a) => {
      if (typeFilter && a.type !== typeFilter) return false;
      if (mode === 'activities' && statusFilter === 'open' && a.isCompleted) return false;
      if (mode === 'activities' && statusFilter === 'completed' && !a.isCompleted) return false;
      if (search.trim()) {
        const hay = `${a.companyName} ${a.summary} ${a.outcome ?? ''} ${a.nextStep ?? ''}`;
        if (!matchesNormalizedQuery(hay, search)) return false;
      }
      return true;
    });

    const dirMul = sortDir === 'asc' ? 1 : -1;
    const collator = new Intl.Collator(locale === 'ar' ? 'ar' : 'en', {
      sensitivity: 'base',
      numeric: true,
    });

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'companyName':
          return collator.compare(a.companyName, b.companyName) * dirMul;
        case 'dueAt': {
          const da = a.dueAt?.getTime() ?? null;
          const db = b.dueAt?.getTime() ?? null;
          if (da === null && db === null) return 0;
          if (da === null) return 1;
          if (db === null) return -1;
          return (da - db) * dirMul;
        }
        case 'occurredAt':
        default:
          return (a.occurredAt.getTime() - b.occurredAt.getTime()) * dirMul;
      }
    });
  }, [baseList, typeFilter, statusFilter, mode, search, sortBy, sortDir, locale]);

  useEffect(() => {
    setPage(1);
  }, [search, typeFilter, statusFilter, bucket, sortBy, sortDir, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredSorted.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedList = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredSorted.slice(start, start + pageSize);
  }, [filteredSorted, currentPage, pageSize]);

  const resetFilters = () => {
    setSearch('');
    setTypeFilter('');
    setStatusFilter('');
    setPage(1);
  };

  const activeFilterItems = useMemo<ActiveFilterItem[]>(() => {
    const items: ActiveFilterItem[] = [];
    if (search.trim()) {
      items.push({
        key: 'search',
        label: t('common.search'),
        value: search.trim(),
        onClear: () => setSearch(''),
      });
    }
    if (typeFilter) {
      items.push({
        key: 'type',
        label: t('activities.type'),
        value: t(`activities.types.${typeFilter}`),
        onClear: () => setTypeFilter(''),
      });
    }
    if (mode === 'activities' && statusFilter) {
      items.push({
        key: 'status',
        label: t('opportunities.status'),
        value: statusFilter === 'completed' ? t('common.completed') : t('common.open'),
        onClear: () => setStatusFilter(''),
      });
    }
    return items;
  }, [search, typeFilter, statusFilter, mode, t]);

  const handleCompleteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !completing) return;
    // Half a next step used to be dropped without a word, and the customer with it.
    if (Boolean(nextSummary.trim()) !== Boolean(nextDue)) {
      showToast(
        locale === 'ar'
          ? 'المتابعة الجديدة محتاجة خطوة وتاريخ مع بعض'
          : 'A new follow-up needs both a next step and a due date',
        'error',
      );
      return;
    }
    setBusy(true);
    try {
      const nextFollowUp =
        nextSummary.trim() && nextDue
          ? {
              summary: nextSummary.trim(),
              dueAt: dateTimeInTimezoneToUtc(nextDue, '10:00', timezone),
              type: nextType,
            }
          : null;

      await completeFollowUpAndScheduleNext(
        user.uid,
        user.email || user.uid,
        completing,
        outcome.trim(),
        nextFollowUp,
      );
      setCompleting(null);
      setOutcome('');
      setNextSummary('');
      setNextDue('');
      showToast(locale === 'ar' ? 'تم إكمال المتابعة' : 'Follow-up completed');
      onDataChanged();
      
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page>
      <PageHeader
        title={mode === 'follow-ups' ? t('activities.followUpsTitle') : t('activities.title')}
        subtitle={t('activities.subtitle')}
        badge={
          !loading && <PageHeaderBadge numeric>{formatNumber(filteredSorted.length)}</PageHeaderBadge>
        }
        actions={
          <PageHeaderActions>
          {mode === 'follow-ups' && (
            <SegmentedControl
              value={bucket}
              onChange={setBucket}
              options={[
                { value: 'overdue', label: `${t('common.overdue')} (${followUpsByBucket.overdue.length})` },
                { value: 'today', label: `${t('common.today')} (${followUpsByBucket.today.length})` },
                { value: 'tomorrow', label: `${t('common.tomorrow')} (${followUpsByBucket.tomorrow.length})` },
                { value: 'week', label: `${t('common.thisWeek')} (${followUpsByBucket.week.length})` },
              ]}
            />
          )}
          </PageHeaderActions>
        }
      />

      {mode === 'follow-ups' && (
        <FollowupsCard timezone={timezone} revision={refreshTick} onSelectCompany={onSelectCompany} onMoved={onDataChanged} />
      )}

      {/* Search, Type, Status & Sort Toolbar */}
      <PanelCard>
        <div className="crm-filter-grid">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={
              locale === 'ar'
                ? 'ابحث باسم الشركة أو ملخص النشاط...'
                : 'Search by company name or activity summary...'
            }
            className="crm-filter-search w-full min-w-0"
          />

          <Select
            className="w-full min-w-0 text-xs"
            value={typeFilter}
            onChange={(e) => setTypeFilter((e.target.value as ActivityType) || '')}
            aria-label={t('activities.type')}
          >
            <option value="">{t('common.allTypes')}</option>
            {ACTIVITY_TYPES.map((tp) => (
              <option key={tp} value={tp}>
                {t(`activities.types.${tp}`)}
              </option>
            ))}
          </Select>

          {mode === 'activities' && (
            <Select
              className="w-full min-w-0 text-xs"
              value={statusFilter}
              onChange={(e) => setStatusFilter((e.target.value as 'open' | 'completed') || '')}
              aria-label={t('opportunities.status')}
            >
              <option value="">{t('common.allStatuses')}</option>
              <option value="open">{t('common.open')}</option>
              <option value="completed">{t('common.completed')}</option>
            </Select>
          )}

          <Row wrap={false} className="min-w-0">
            <Select
              className="w-full min-w-0 text-xs"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ActivitySortField)}
              aria-label={t('common.sortBy')}
            >
              <option value="occurredAt">{t('activities.occurredAt')}</option>
              <option value="dueAt">{t('activities.dueAt')}</option>
              <option value="companyName">{locale === 'ar' ? 'الشركة' : 'Company'}</option>
            </Select>
          </Row>
        </div>

        <ActiveFilterBar
          items={activeFilterItems}
          onClearAll={resetFilters}
          clearAllLabel={t('common.clearAll')}
        />
      </PanelCard>

      {loading ? (
        <LoadingState rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />
      ) : filteredSorted.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          headingLevel={2}
          title={t('common.noData')}
          description={mode === 'follow-ups' && activeFilterItems.length === 0 ? t('activities.followUpsEmpty') : undefined}
          action={
            activeFilterItems.length > 0 ? (
              <Button variant="secondary" size="sm" onClick={resetFilters}>
                {t('common.resetFilters')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <Card className="divide-y divide-[var(--border)]">
            {pagedList.map((act) => (
              <RecordRow key={act.id}>
                <Stack space="tight" className="min-w-0 flex-1">
                  <div className="crm-row text-xs">
                    <ClientName companyId={act.companyId} name={act.companyName} load={fetchCompanyCard} onOpen={onSelectCompany} className="font-semibold text-[var(--foreground)] hover:text-[var(--accent-text)] cursor-pointer" />
                    <span className="text-[var(--muted-foreground)]">·</span>
                    <span className="text-[var(--accent-text)]">{t(`activities.types.${act.type}`)}</span>
                    <span className="text-[var(--muted-foreground)]">·</span>
                    <StatusText tone={act.isCompleted ? 'success' : 'warning'}>
                      {act.isCompleted ? t('common.completed') : t('common.open')}
                    </StatusText>
                  </div>
                  <div className="text-sm text-[var(--foreground)]">{act.summary}</div>
                  <Row space="loose" className="text-xs tabular-nums text-[var(--muted-foreground)]">
                    <span>{formatDateTime(act.occurredAt, locale, timezone)}</span>
                    {act.dueAt && (
                      <span className="text-[var(--warning-text)]">
                        {t('activities.dueAt')}: {formatDateOnly(act.dueAt, locale, timezone)}
                      </span>
                    )}
                  </Row>
                </Stack>

                {!act.isCompleted && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setCompleting(act);
                      setOutcome(act.outcome ?? '');
                      setNextSummary('');
                      setNextDue('');
                    }}
                  >
                    <CheckCircle2 className="w-4 h-4 text-[var(--accent-text)]" />
                    <span>{t('activities.completeAction')}</span>
                  </Button>
                )}
              </RecordRow>
            ))}
          </Card>

          <DataPagination
            page={currentPage}
            pageSize={pageSize}
            totalItems={filteredSorted.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            locale={locale}
          />
        </>
      )}

      <Dialog
        open={Boolean(completing)}
        onClose={() => setCompleting(null)}
        title={t('activities.completeAction')}
        subtitle={completing?.companyName}
        maxWidthClass="max-w-md"
      >
        <Form onSubmit={(e) => void handleCompleteSubmit(e)} className="crm-form-rows">
          <FormField label={t('activities.outcome')}>
            <Textarea
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
              placeholder={locale === 'ar' ? 'ماذا تم في هذا التواصل؟' : 'What was the outcome?'}
            />
          </FormField>

          <FormRows divided>
            <div className="text-xs font-semibold text-[var(--foreground)]">
              {t('activities.scheduleNext')}
            </div>
            <FormField label={t('activities.type')}>
              <Select
                value={nextType}
                onChange={(e) => setNextType(e.target.value as Activity['type'])}
              >
                {(['call', 'whatsapp', 'email', 'meeting', 'visit', 'task'] as Activity['type'][]).map(
                  (tp) => (
                    <option key={tp} value={tp}>
                      {t(`activities.types.${tp}`)}
                    </option>
                  ),
                )}
              </Select>
            </FormField>
            <FormField label={t('activities.nextStep')}>
              <Input
                value={nextSummary}
                onChange={(e) => setNextSummary(e.target.value)}
                placeholder={locale === 'ar' ? 'اتصال متابعة لإرسال العرض' : 'Follow-up call for proposal'}
              />
            </FormField>
            <FormField label={t('activities.dueAt')}>
              <DatePicker
                value={nextDue}
                onChange={setNextDue}
              />
            </FormField>
          </FormRows>

          <div className="crm-row" data-justify="end">
            <Button variant="secondary" size="sm" type="button" onClick={() => setCompleting(null)}>
              {t('common.cancel')}
            </Button>
            <Button size="sm" type="submit" loading={busy}>
              {t('common.confirm')}
            </Button>
          </div>
        </Form>
      </Dialog>
    </Page>
  );
}
