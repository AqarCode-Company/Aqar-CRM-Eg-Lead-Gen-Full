import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  GitBranch,
} from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { formatAppError } from '../../lib/errors';
import { formatDateOnly, formatNumber } from '../../lib/formatting';
import { matchesNormalizedQuery } from '../../lib/normalization';
import { listOpportunities, transitionOpportunityStage } from '../../services/crmService';
import type {
  Opportunity,
  OpportunityStatus,
  PipelineStage,
  ReferenceDataBundle,
} from '../../types/crm';
import { useToast } from '../../components/feedback/ToastContext';
import {
  ActiveFilterBar,
  ActiveFilterItem,
  DataPagination,
  SortableTableHead,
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
  LoadingState,
  SearchInput,
  SegmentedControl,
  Select,
  StatusText,
  Textarea,
} from '../../components/ui/Primitives';

interface OpportunitiesViewProps {
  refs: ReferenceDataBundle;
  onSelectCompany: (companyId: string) => void;
  onDataChanged: () => void;
  refreshTick: number;
}

type OppSortField = 'updatedAt' | 'estimatedValue' | 'probability' | 'companyName' | 'stage';

export function OpportunitiesView({
  refs,
  onSelectCompany,
  onDataChanged,
  refreshTick,
}: OpportunitiesViewProps) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();

  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');

  const [search, setSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<OpportunityStatus | ''>('');
  const [stageFilter, setStageFilter] = useState('');
  const [sortBy, setSortBy] = useState<OppSortField>('updatedAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [draggedOppId, setDraggedOppId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);

  const [stagePrompt, setStagePrompt] = useState<{
    opp: Opportunity;
    targetStage: PipelineStage;
  } | null>(null);
  const [lostReason, setLostReason] = useState('');
  const [deferredUntil, setDeferredUntil] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const items = await listOpportunities(user.uid, 500);
      setOpportunities(items);
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [user?.uid, refreshTick]);

  const activeStages = useMemo(() => {
    const relevant = refs.pipelineStages.filter(
      (s) => !sectorFilter || s.sectorId === sectorFilter,
    );
    const sorted = [...relevant].sort((a, b) => a.position - b.position);
    if (sectorFilter) return sorted;

    // Deduplicate stage codes across sectors by position while keeping valid stage references
    const seen = new Map<string, PipelineStage>();
    for (const st of sorted) {
      if (!seen.has(st.code)) seen.set(st.code, st);
    }
    return Array.from(seen.values());
  }, [refs.pipelineStages, sectorFilter]);

  const stagePositionMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const st of refs.pipelineStages) {
      map.set(`${st.sectorId}:${st.code}`, st.position);
      if (!map.has(st.code)) map.set(st.code, st.position);
    }
    return map;
  }, [refs.pipelineStages]);

  const filteredSortedOpps = useMemo(() => {
    const filtered = opportunities.filter((o) => {
      if (sectorFilter && o.sectorId !== sectorFilter) return false;
      if (statusFilter && o.status !== statusFilter) return false;
      if (stageFilter && o.stageCode !== stageFilter) return false;
      if (search.trim()) {
        const hay = `${o.companyName} ${o.title} ${o.notes ?? ''} ${o.stageCode}`;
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
        case 'estimatedValue': {
          const va = a.estimatedValue;
          const vb = b.estimatedValue;
          if (va === null && vb === null) return 0;
          if (va === null) return 1;
          if (vb === null) return -1;
          return (va - vb) * dirMul;
        }
        case 'probability': {
          const pa = a.probability ?? 0;
          const pb = b.probability ?? 0;
          return (pa - pb) * dirMul;
        }
        case 'companyName':
          return collator.compare(a.companyName, b.companyName) * dirMul;
        case 'stage': {
          const pa = stagePositionMap.get(`${a.sectorId}:${a.stageCode}`) ?? stagePositionMap.get(a.stageCode) ?? 99;
          const pb = stagePositionMap.get(`${b.sectorId}:${b.stageCode}`) ?? stagePositionMap.get(b.stageCode) ?? 99;
          return (pa - pb) * dirMul;
        }
        case 'updatedAt':
        default: {
          const ta = a.updatedAt?.getTime() ?? a.createdAt?.getTime() ?? 0;
          const tb = b.updatedAt?.getTime() ?? b.createdAt?.getTime() ?? 0;
          return (ta - tb) * dirMul;
        }
      }
    });
  }, [
    opportunities,
    sectorFilter,
    statusFilter,
    stageFilter,
    search,
    sortBy,
    sortDir,
    locale,
    stagePositionMap,
  ]);

  useEffect(() => {
    setPage(1);
  }, [search, sectorFilter, statusFilter, stageFilter, sortBy, sortDir, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredSortedOpps.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedOpps = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredSortedOpps.slice(start, start + pageSize);
  }, [filteredSortedOpps, currentPage, pageSize]);

  const summaryStats = useMemo(() => {
    let totalValue = 0;
    let weightedValue = 0;
    for (const o of filteredSortedOpps) {
      const val = o.estimatedValue ?? 0;
      totalValue += val;
      weightedValue += val * ((o.probability ?? 0) / 100);
    }
    return { totalValue, weightedValue };
  }, [filteredSortedOpps]);

  const handleSort = (field: OppSortField) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'companyName' || field === 'stage' ? 'asc' : 'desc');
    }
  };

  const resetAllFilters = () => {
    setSearch('');
    setSectorFilter('');
    setStatusFilter('');
    setStageFilter('');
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
    if (sectorFilter) {
      const s = refs.sectors.find((x) => x.id === sectorFilter);
      items.push({
        key: 'sector',
        label: t('companies.sector'),
        value: s ? (locale === 'ar' ? s.nameAr : s.nameEn) : sectorFilter,
        onClear: () => setSectorFilter(''),
      });
    }
    if (statusFilter) {
      items.push({
        key: 'status',
        label: t('opportunities.status'),
        value: t(`opportunities.statuses.${statusFilter}`),
        onClear: () => setStatusFilter(''),
      });
    }
    if (stageFilter) {
      const st = activeStages.find((x) => x.code === stageFilter);
      items.push({
        key: 'stage',
        label: t('opportunities.stage'),
        value: st ? (locale === 'ar' ? st.nameAr : st.nameEn) : stageFilter,
        onClear: () => setStageFilter(''),
      });
    }
    return items;
  }, [search, sectorFilter, statusFilter, stageFilter, refs.sectors, activeStages, locale, t]);

  const resolveTargetStageForOpp = (opp: Opportunity, targetCode: string): PipelineStage | undefined =>
    refs.pipelineStages.find((s) => s.sectorId === opp.sectorId && s.code === targetCode) ??
    refs.pipelineStages.find((s) => s.code === targetCode);

  const moveOpportunityToStage = async (opp: Opportunity, targetStage: PipelineStage) => {
    if (!user || opp.stageCode === targetStage.code) return;
    const matchedStage = resolveTargetStageForOpp(opp, targetStage.code) ?? targetStage;
    if (matchedStage.outcomeType === 'lost' || matchedStage.outcomeType === 'deferred') {
      setStagePrompt({ opp, targetStage: matchedStage });
      setLostReason('');
      setDeferredUntil('');
      return;
    }
    const prevStage = opp.stageCode;
    const prevStatus = opp.status;
    setOpportunities((prev) =>
      prev.map((o) =>
        o.id === opp.id
          ? { ...o, stageCode: matchedStage.code, stageId: matchedStage.id, status: matchedStage.outcomeType }
          : o,
      ),
    );
    try {
      await transitionOpportunityStage(user.uid, user.email || user.uid, opp, matchedStage);
      showToast(locale === 'ar' ? 'تم تحديث المرحلة وتسجيل النشاط' : 'Stage transitioned');
      onDataChanged();
      await load();
    } catch (err) {
      setOpportunities((prev) =>
        prev.map((o) => (o.id === opp.id ? { ...o, stageCode: prevStage, status: prevStatus } : o)),
      );
      showToast(formatAppError(err, locale), 'error');
    }
  };

  const confirmStagePrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !stagePrompt) return;
    setBusy(true);
    try {
      await transitionOpportunityStage(
        user.uid,
        user.email || user.uid,
        stagePrompt.opp,
        stagePrompt.targetStage,
        {
          lostReason: lostReason.trim() || null,
          deferredUntil: deferredUntil ? new Date(`${deferredUntil}T09:00:00`) : null,
        },
      );
      setStagePrompt(null);
      showToast(locale === 'ar' ? 'تم تحديث المرحلة' : 'Stage updated');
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
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="text-xl font-semibold text-[var(--foreground)]">
              {t('opportunities.title')}
            </h1>
            {!loading && (
              <span className="text-xs font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                ({formatNumber(filteredSortedOpps.length)} · {t('opportunities.totalValue')}:{' '}
                {formatNumber(Math.round(summaryStats.totalValue))})
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            {t('opportunities.subtitle')}
          </p>
        </div>

        <SegmentedControl
          value={viewMode}
          onChange={setViewMode}
          options={[
            { value: 'kanban', label: t('opportunities.kanbanView') },
            { value: 'table', label: t('opportunities.tableView') },
          ]}
        />
      </div>

      {/* Search, Filters & Sort Toolbar */}
      <Card className="p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={
              locale === 'ar'
                ? 'ابحث باسم الشركة أو عنوان الفرصة...'
                : 'Search by company name or opportunity title...'
            }
            className="flex-1 min-w-[220px]"
          />

          <Select
            className="w-44 text-xs"
            value={sectorFilter}
            onChange={(e) => {
              setSectorFilter(e.target.value);
              setStageFilter('');
            }}
            aria-label={t('companies.sector')}
          >
            <option value="">{t('opportunities.allSectors')}</option>
            {refs.sectors.map((s) => (
              <option key={s.id} value={s.id}>
                {locale === 'ar' ? s.nameAr : s.nameEn}
              </option>
            ))}
          </Select>

          <Select
            className="w-36 text-xs"
            value={statusFilter}
            onChange={(e) => setStatusFilter((e.target.value as OpportunityStatus) || '')}
            aria-label={t('opportunities.status')}
          >
            <option value="">{t('common.allStatuses')}</option>
            {(['open', 'won', 'lost', 'deferred'] as OpportunityStatus[]).map((st) => (
              <option key={st} value={st}>
                {t(`opportunities.statuses.${st}`)}
              </option>
            ))}
          </Select>

          <Select
            className="w-40 text-xs"
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            aria-label={t('opportunities.stage')}
          >
            <option value="">{t('opportunities.stage')}: {t('common.all')}</option>
            {activeStages.map((st) => (
              <option key={st.code} value={st.code}>
                {locale === 'ar' ? st.nameAr : st.nameEn}
              </option>
            ))}
          </Select>

          <div className="flex items-center gap-1.5">
            <Select
              className="w-40 text-xs"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as OppSortField)}
              aria-label={t('common.sortBy')}
            >
              <option value="updatedAt">{t('opportunities.sortOptions.updatedAt')}</option>
              <option value="estimatedValue">{t('opportunities.sortOptions.estimatedValue')}</option>
              <option value="probability">{t('opportunities.sortOptions.probability')}</option>
              <option value="companyName">{t('opportunities.sortOptions.companyName')}</option>
              <option value="stage">{t('opportunities.sortOptions.stage')}</option>
            </Select>
            <Button
              variant="secondary"
              size="icon"
              onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
              title={sortDir === 'asc' ? t('common.ascending') : t('common.descending')}
              aria-label={sortDir === 'asc' ? t('common.ascending') : t('common.descending')}
            >
              {sortDir === 'asc' ? (
                <ArrowUpNarrowWide className="w-4 h-4 text-[var(--accent)]" />
              ) : (
                <ArrowDownWideNarrow className="w-4 h-4 text-[var(--accent)]" />
              )}
            </Button>
          </div>
        </div>

        <ActiveFilterBar
          items={activeFilterItems}
          onClearAll={resetAllFilters}
          clearAllLabel={t('common.clearAll')}
        />
      </Card>

      {loading ? (
        <LoadingState rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />
      ) : filteredSortedOpps.length === 0 ? (
        <EmptyState
          icon={GitBranch}
          title={t('common.noData')}
          action={
            activeFilterItems.length > 0 ? (
              <Button variant="secondary" size="sm" onClick={resetAllFilters}>
                {t('common.resetFilters')}
              </Button>
            ) : undefined
          }
        />
      ) : viewMode === 'kanban' ? (
        <div className="flex gap-3 overflow-x-auto pb-3">
          {activeStages.map((stage) => {
            const stageOpps = filteredSortedOpps.filter((o) => o.stageCode === stage.code);
            const stageValueSum = stageOpps.reduce((sum, o) => sum + (o.estimatedValue ?? 0), 0);
            const isDropTarget = dragOverStage === stage.code;

            return (
              <div
                key={stage.code}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverStage !== stage.code) setDragOverStage(stage.code);
                }}
                onDragLeave={() => {
                  if (dragOverStage === stage.code) setDragOverStage(null);
                }}
                onDrop={() => {
                  setDragOverStage(null);
                  if (!draggedOppId) return;
                  const opp = filteredSortedOpps.find((o) => o.id === draggedOppId);
                  setDraggedOppId(null);
                  if (opp) void moveOpportunityToStage(opp, stage);
                }}
                className={`w-76 shrink-0 rounded-xl border bg-[var(--surface)] shadow-[var(--shadow-card)] flex flex-col max-h-[72vh] transition-colors duration-150 ${
                  isDropTarget
                    ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/25 bg-[var(--accent)]/5'
                    : 'border-[var(--border)]'
                }`}
              >
                <div className="border-b border-[var(--border)] px-3.5 py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--foreground)] truncate">
                      {locale === 'ar' ? stage.nameAr : stage.nameEn}
                    </span>
                    <span className="text-xs font-mono-tech tabular-nums font-semibold text-[var(--foreground)] shrink-0">
                      {formatNumber(stageOpps.length)}
                    </span>
                  </div>
                  {stageValueSum > 0 && (
                    <div className="text-[11px] font-mono-tech tabular-nums text-[var(--accent)]">
                      {formatNumber(Math.round(stageValueSum))} {stageOpps[0]?.currency || 'EGP'}
                    </div>
                  )}
                </div>

                <div className="p-2.5 space-y-2 overflow-y-auto flex-1">
                  {stageOpps.length === 0 ? (
                    <div className="py-8 text-center text-[11px] text-[var(--muted-foreground)]">
                      {t('common.noData')}
                    </div>
                  ) : (
                    stageOpps.map((opp) => {
                      const oppStages = refs.pipelineStages
                        .filter((s) => s.sectorId === opp.sectorId)
                        .sort((a, b) => a.position - b.position);
                      const selectStages = oppStages.length > 0 ? oppStages : activeStages;

                      return (
                        <div
                          key={opp.id}
                          draggable
                          onDragStart={() => setDraggedOppId(opp.id)}
                          onDragEnd={() => {
                            setDraggedOppId(null);
                            setDragOverStage(null);
                          }}
                          className="rounded-lg border border-[var(--border)] bg-[var(--canvas)] p-3 space-y-2 cursor-grab active:cursor-grabbing hover:border-[var(--accent)]/50 transition-colors duration-150"
                        >
                          <button
                            type="button"
                            onClick={() => onSelectCompany(opp.companyId)}
                            className="text-start text-xs font-semibold text-[var(--foreground)] hover:text-[var(--accent)] cursor-pointer block truncate w-full"
                          >
                            {opp.companyName}
                          </button>
                          <div className="text-xs text-[var(--muted-foreground)] truncate">
                            {opp.title}
                          </div>
                          <div className="flex items-center justify-between gap-2 text-xs font-mono-tech tabular-nums">
                            <span className="text-[var(--accent)] font-medium">
                              {opp.estimatedValue !== null
                                ? `${formatNumber(opp.estimatedValue)} ${opp.currency || 'EGP'}`
                                : '—'}
                            </span>
                            {opp.probability !== null && (
                              <span className="text-[11px] text-[var(--muted-foreground)]">
                                {formatNumber(opp.probability)}%
                              </span>
                            )}
                          </div>
                          <Select
                            className="h-8 text-[11px]"
                            value={opp.stageCode}
                            onChange={(e) => {
                              const next = selectStages.find((s) => s.code === e.target.value);
                              if (next) void moveOpportunityToStage(opp, next);
                            }}
                          >
                            {selectStages.map((s) => (
                              <option key={s.id} value={s.code}>
                                {locale === 'ar' ? s.nameAr : s.nameEn}
                              </option>
                            ))}
                          </Select>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <>
          <Card className="overflow-x-auto">
            <table className="w-full text-start border-collapse text-xs">
              <thead className="bg-[var(--surface-secondary)]/70">
                <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)]">
                  <SortableTableHead
                    label={locale === 'ar' ? 'الشركة' : 'Company'}
                    active={sortBy === 'companyName'}
                    dir={sortDir}
                    onSort={() => handleSort('companyName')}
                  />
                  <th className="py-2.5 px-3 text-start font-medium whitespace-nowrap">
                    {t('opportunities.opportunityTitle')}
                  </th>
                  <SortableTableHead
                    label={t('opportunities.stage')}
                    active={sortBy === 'stage'}
                    dir={sortDir}
                    onSort={() => handleSort('stage')}
                  />
                  <th className="py-2.5 px-3 text-start font-medium whitespace-nowrap">
                    {t('opportunities.status')}
                  </th>
                  <SortableTableHead
                    label={t('opportunities.probability')}
                    active={sortBy === 'probability'}
                    dir={sortDir}
                    onSort={() => handleSort('probability')}
                    align="end"
                  />
                  <SortableTableHead
                    label={t('opportunities.estimatedValue')}
                    active={sortBy === 'estimatedValue'}
                    dir={sortDir}
                    onSort={() => handleSort('estimatedValue')}
                    align="end"
                  />
                  <SortableTableHead
                    label={t('common.updatedAt')}
                    active={sortBy === 'updatedAt'}
                    dir={sortDir}
                    onSort={() => handleSort('updatedAt')}
                  />
                  <th className="py-2.5 px-3 text-start font-medium whitespace-nowrap">
                    {t('opportunities.moveStage')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {pagedOpps.map((opp) => {
                  const st = resolveTargetStageForOpp(opp, opp.stageCode);
                  const oppStages = refs.pipelineStages
                    .filter((s) => s.sectorId === opp.sectorId)
                    .sort((a, b) => a.position - b.position);
                  const selectStages = oppStages.length > 0 ? oppStages : activeStages;

                  return (
                    <tr key={opp.id} className="hover:bg-[var(--surface-muted)]/70 transition-colors">
                      <td className="py-2.5 px-3 font-medium">
                        <button
                          type="button"
                          onClick={() => onSelectCompany(opp.companyId)}
                          className="hover:text-[var(--accent)] cursor-pointer text-start"
                        >
                          {opp.companyName}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-[var(--muted-foreground)]">{opp.title}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {st ? (locale === 'ar' ? st.nameAr : st.nameEn) : opp.stageCode}
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusText
                          tone={
                            opp.status === 'won'
                              ? 'success'
                              : opp.status === 'lost'
                                ? 'error'
                                : opp.status === 'deferred'
                                  ? 'warning'
                                  : 'info'
                          }
                        >
                          {t(`opportunities.statuses.${opp.status}`)}
                        </StatusText>
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                        {opp.probability !== null ? `${formatNumber(opp.probability)}%` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono-tech tabular-nums">
                        {opp.estimatedValue !== null
                          ? `${formatNumber(opp.estimatedValue)} ${opp.currency || ''}`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech tabular-nums text-[var(--muted-foreground)] whitespace-nowrap">
                        {formatDateOnly(opp.updatedAt, locale)}
                      </td>
                      <td className="py-2.5 px-3">
                        <Select
                          className="h-8 w-40 text-xs"
                          value={opp.stageCode}
                          onChange={(e) => {
                            const next = selectStages.find((s) => s.code === e.target.value);
                            if (next) void moveOpportunityToStage(opp, next);
                          }}
                        >
                          {selectStages.map((s) => (
                            <option key={s.id} value={s.code}>
                              {locale === 'ar' ? s.nameAr : s.nameEn}
                            </option>
                          ))}
                        </Select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>

          <DataPagination
            page={currentPage}
            pageSize={pageSize}
            totalItems={filteredSortedOpps.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            locale={locale}
          />
        </>
      )}

      <Dialog
        open={Boolean(stagePrompt)}
        onClose={() => setStagePrompt(null)}
        title={
          stagePrompt
            ? locale === 'ar'
              ? stagePrompt.targetStage.nameAr
              : stagePrompt.targetStage.nameEn
            : ''
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void confirmStagePrompt(e)} className="space-y-4">
          {stagePrompt?.targetStage.outcomeType === 'lost' && (
            <FormField label={t('opportunities.lostReason')} required>
              <Textarea
                autoFocus
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value)}
                required
              />
            </FormField>
          )}
          {stagePrompt?.targetStage.outcomeType === 'deferred' && (
            <FormField label={t('opportunities.deferredUntil')} required>
              <DatePicker
                value={deferredUntil}
                onChange={setDeferredUntil}
                required
              />
            </FormField>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" type="button" onClick={() => setStagePrompt(null)}>
              {t('common.cancel')}
            </Button>
            <Button size="sm" type="submit" loading={busy}>
              {t('common.confirm')}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
