import React, { useEffect, useMemo, useState } from 'react';
import { Form } from '../../components/ui/Form';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  CalendarClock,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { formatAppError } from '../../lib/errors';
import { createAbortableRequestController, createRequestSequenceGuard } from '../../lib/requestSequence';
import { formatDateOnly, formatDateTime, formatNumber } from '../../lib/formatting';
import { matchesNormalizedQuery } from '../../lib/normalization';
import { completeFollowUpAndScheduleNext, listActivities } from '../../services/crmService';
import type { Activity, ActivityType } from '../../types/crm';
import { useToast } from '../../components/feedback/ToastContext';
import {
  ActiveFilterBar,
  ActiveFilterItem,
  DataPagination,
  SortDir,
} from '../../components/ui/DataWorkspace';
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
} from '../../components/ui/Primitives';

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
      const items = await listActivities(user.uid, 500, signal);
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
  }, [user?.uid, refreshTick]);

  const followUpsByBucket = useMemo(() => {
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const endTomorrow = new Date(endToday.getTime() + 24 * 60 * 60 * 1000);
    const endWeek = new Date(endToday.getTime() + 7 * 24 * 60 * 60 * 1000);

    const pending = activities.filter((a) => !a.isCompleted && a.dueAt !== null);

    return {
      overdue: pending.filter((a) => a.dueAt! < startToday),
      today: pending.filter((a) => a.dueAt! >= startToday && a.dueAt! <= endToday),
      tomorrow: pending.filter((a) => a.dueAt! > endToday && a.dueAt! <= endTomorrow),
      week: pending.filter((a) => a.dueAt! >= startToday && a.dueAt! <= endWeek),
    };
  }, [activities]);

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
    setBusy(true);
    try {
      const nextFollowUp =
        nextSummary.trim() && nextDue
          ? {
              summary: nextSummary.trim(),
              dueAt: new Date(`${nextDue}T10:00:00`),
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
      await load();
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h1 className="text-xl font-semibold text-[var(--foreground)]">
              {mode === 'follow-ups' ? t('activities.followUpsTitle') : t('activities.title')}
            </h1>
            {!loading && (
              <span className="text-xs font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                ({formatNumber(filteredSorted.length)})
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            {t('activities.subtitle')}
          </p>
        </div>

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
      </div>

      {/* Search, Type, Status & Sort Toolbar */}
      <Card className="p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={
              locale === 'ar'
                ? 'ابحث باسم الشركة أو ملخص النشاط...'
                : 'Search by company name or activity summary...'
            }
            className="w-full min-w-0 sm:w-auto sm:flex-1 sm:min-w-[220px]"
          />

          <Select
            className="w-40 text-xs"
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
              className="w-36 text-xs"
              value={statusFilter}
              onChange={(e) => setStatusFilter((e.target.value as 'open' | 'completed') || '')}
              aria-label={t('opportunities.status')}
            >
              <option value="">{t('common.allStatuses')}</option>
              <option value="open">{t('common.open')}</option>
              <option value="completed">{t('common.completed')}</option>
            </Select>
          )}

          <div className="flex items-center gap-1.5">
            <Select
              className="w-40 text-xs"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ActivitySortField)}
              aria-label={t('common.sortBy')}
            >
              <option value="occurredAt">{t('activities.occurredAt')}</option>
              <option value="dueAt">{t('activities.dueAt')}</option>
              <option value="companyName">{locale === 'ar' ? 'الشركة' : 'Company'}</option>
            </Select>
          </div>
        </div>

        <ActiveFilterBar
          items={activeFilterItems}
          onClearAll={resetFilters}
          clearAllLabel={t('common.clearAll')}
        />
      </Card>

      {loading ? (
        <LoadingState rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />
      ) : filteredSorted.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title={t('common.noData')}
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
              <div
                key={act.id}
                className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-[var(--surface-muted)]/70 transition-colors duration-150"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => onSelectCompany(act.companyId)}
                      className="font-semibold text-[var(--foreground)] hover:text-[var(--accent)] cursor-pointer"
                    >
                      {act.companyName}
                    </button>
                    <span className="text-[var(--muted-foreground)]">·</span>
                    <span className="text-[var(--accent)]">{t(`activities.types.${act.type}`)}</span>
                    <span className="text-[var(--muted-foreground)]">·</span>
                    <StatusText tone={act.isCompleted ? 'success' : 'warning'}>
                      {act.isCompleted ? t('common.completed') : t('common.open')}
                    </StatusText>
                  </div>
                  <div className="text-sm text-[var(--foreground)]">{act.summary}</div>
                  <div className="text-xs font-mono-tech tabular-nums text-[var(--muted-foreground)] flex flex-wrap gap-3">
                    <span>{formatDateTime(act.occurredAt, locale, timezone)}</span>
                    {act.dueAt && (
                      <span className="text-[var(--warning)]">
                        {t('activities.dueAt')}: {formatDateOnly(act.dueAt, locale, timezone)}
                      </span>
                    )}
                  </div>
                </div>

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
                    <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                    <span>{t('activities.completeAction')}</span>
                  </Button>
                )}
              </div>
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
        <Form onSubmit={(e) => void handleCompleteSubmit(e)} className="space-y-4">
          <FormField label={t('activities.outcome')}>
            <Textarea
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
              placeholder={locale === 'ar' ? 'ماذا تم في هذا التواصل؟' : 'What was the outcome?'}
            />
          </FormField>

          <div className="border-t border-[var(--border)] pt-3 space-y-3">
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
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" type="button" onClick={() => setCompleting(null)}>
              {t('common.cancel')}
            </Button>
            <Button size="sm" type="submit" loading={busy}>
              {t('common.confirm')}
            </Button>
          </div>
        </Form>
      </Dialog>
    </div>
  );
}
