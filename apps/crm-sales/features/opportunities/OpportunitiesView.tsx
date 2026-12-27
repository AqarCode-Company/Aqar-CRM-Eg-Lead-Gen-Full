import React, { useEffect, useMemo, useState } from 'react';
import { Page, PanelCard, Row } from '@aqar/ui/layout';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  GitBranch,
} from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { createAbortableRequestController, createRequestSequenceGuard } from '@aqar/shared-utils';
import { formatNumber } from '@aqar/ui/formatting';
import { matchesNormalizedQuery } from '@aqar/shared-utils';
import { fetchBoardData, transitionOpportunityStage } from '../crm/crmService';
import type {
  Opportunity,
  OpportunityStatus,
  PipelineStage,
  ReferenceDataBundle,
} from '../crm/types';
import { useToast } from '@aqar/ui/toast';
import { dateTimeInTimezoneToUtc } from '../activities/timezone';
import { KanbanBoard } from './KanbanBoard';
import { OpportunitiesTable, type OppSortField } from './OpportunitiesTable';
import { parseBoardGrouping, type BoardGrouping } from './boardGrouping';
import {
  ActiveFilterBar,
  ActiveFilterItem,
  DataPagination,
  SortDir,
} from '@aqar/ui/data-workspace';
import {
  Button,
  DatePicker,
  Dialog,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  SearchInput,
  SegmentedControl,
  Select,
  Textarea,
} from '@aqar/ui/primitives';
import { IconButton } from '@aqar/ui/controls';

import { Form } from '@aqar/ui/form';
import { PageHeader } from '@aqar/ui/page-header';
import { setScope, useScope } from '@aqar/ui/shell/scope';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';
import { PageHeaderBadge } from '@aqar/ui/page-header-badge';
interface OpportunitiesViewProps {
  refs: ReferenceDataBundle;
  timezone: string;
  onSelectCompany: (companyId: string) => void;
  onDataChanged: () => void;
  refreshTick: number;
}

export function OpportunitiesView({
  refs,
  timezone,
  onSelectCompany,
  onDataChanged,
  refreshTick,
}: OpportunitiesViewProps) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();
  const scope = useScope();

  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');

  // Board grouping lives in the URL so a reload or a shared link keeps the swimlanes
  // the user was looking at.
  const [grouping, setGrouping] = useState<BoardGrouping>(() => {
    if (typeof window === 'undefined') return 'none';
    return parseBoardGrouping(new URL(window.location.href).searchParams.get('group'));
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (grouping === 'none') url.searchParams.delete('group');
    else url.searchParams.set('group', grouping);
    window.history.replaceState({}, '', url);
  }, [grouping]);

  const [search, setSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<OpportunityStatus | ''>('');
  const [stageFilter, setStageFilter] = useState('');
  const [sortBy, setSortBy] = useState<OppSortField>('updatedAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [stagePrompt, setStagePrompt] = useState<{
    opp: Opportunity;
    targetStage: PipelineStage;
  } | null>(null);
  const [lostReason, setLostReason] = useState('');
  const [deferredUntil, setDeferredUntil] = useState('');
  const [busy, setBusy] = useState(false);
  const [companyGovernorate, setCompanyGovernorate] = useState<
    Map<string, string | null>
  >(() => new Map());
  const [companyCountry, setCompanyCountry] = useState<Map<string, string | null>>(
    () => new Map(),
  );

  const [requestGuard] = useState(createRequestSequenceGuard);
  const [requestAbort] = useState(createAbortableRequestController);

  const load = async () => {
    const signal = requestAbort.begin();
    if (!user) {
      setOpportunities([]);
      setCompanyGovernorate(new Map());
      setCompanyCountry(new Map());
      setError(null);
      setLoading(false);
      return;
    }
    const requestId = requestGuard.begin();
    setLoading(true);
    setError(null);
    try {
      // One request: every opportunity, the company fields the board groups by,
      // and the counts. Rendering is windowed per column, so a large pipeline
      // costs one query, not one DOM node per card.
      const bundle = await fetchBoardData(user.uid, scope, signal);
      if (!requestGuard.isCurrent(requestId)) return;
      setOpportunities(bundle.opportunities);
      setCompanyGovernorate(
        new Map(bundle.companies.map((c) => [c.id, c.governorateId])),
      );
      setCompanyCountry(new Map(bundle.companies.map((c) => [c.id, c.countryId])));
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
  }, [user?.uid, refreshTick, scope]);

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
  }, [search, sectorFilter, statusFilter, stageFilter, scope, sortBy, sortDir, pageSize]);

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
    const prevStageId = opp.stageId;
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
      
    } catch (err) {
      setOpportunities((prev) =>
        prev.map((o) => (o.id === opp.id ? { ...o, stageCode: prevStage, stageId: prevStageId, status: prevStatus } : o)),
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
          deferredUntil: deferredUntil ? dateTimeInTimezoneToUtc(deferredUntil, '09:00', timezone) : null,
        },
      );
      setStagePrompt(null);
      showToast(locale === 'ar' ? 'تم تحديث المرحلة' : 'Stage updated');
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
        title={t('opportunities.title')}
        subtitle={t('opportunities.subtitle')}
        badge={
          !loading && (
            <>
              <PageHeaderBadge numeric>{formatNumber(filteredSortedOpps.length)}</PageHeaderBadge>
              <PageHeaderBadge numeric>
                {t('opportunities.totalValue')}: {formatNumber(Math.round(summaryStats.totalValue))}
              </PageHeaderBadge>
            </>
          )
        }
        actions={
          <PageHeaderActions>
          <SegmentedControl
            value={viewMode}
            onChange={setViewMode}
            options={[
              { value: 'kanban', label: t('opportunities.kanbanView') },
              { value: 'table', label: t('opportunities.tableView') },
            ]}
          />
          </PageHeaderActions>
        }
      />

      {/* Search, Filters & Sort Toolbar */}
      <PanelCard>
        <div className="crm-filter-grid">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={
              locale === 'ar'
                ? 'ابحث باسم الشركة أو عنوان الفرصة...'
                : 'Search by company name or opportunity title...'
            }
            className="crm-filter-search w-full min-w-0"
          />

          <Select
            className="w-full min-w-0 text-xs"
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
            className="w-full min-w-0 text-xs"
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
            className="w-full min-w-0 text-xs"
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

          {viewMode === 'kanban' && (
            <Select
              className="w-full min-w-0 text-xs"
              value={grouping}
              onChange={(e) => setGrouping(e.target.value as BoardGrouping)}
              aria-label={t('opportunities.groupBy')}
            >
              <option value="none">{t('opportunities.groupNone')}</option>
              <option value="sector">{t('opportunities.groupSector')}</option>
              <option value="priority">{t('opportunities.groupPriority')}</option>
              <option value="governorate">{t('opportunities.groupGovernorate')}</option>
            </Select>
          )}

          <Row wrap={false} className="min-w-0">
            <Select
              className="w-full min-w-0 text-xs"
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
            <IconButton
              variant="secondary"
              label={sortDir === 'asc' ? t('common.ascending') : t('common.descending')}
              onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
            >
              {sortDir === 'asc' ? (
                <ArrowUpNarrowWide className="w-4 h-4 text-[var(--accent-text)]" />
              ) : (
                <ArrowDownWideNarrow className="w-4 h-4 text-[var(--accent-text)]" />
              )}
            </IconButton>
          </Row>
        </div>

        <ActiveFilterBar
          items={activeFilterItems}
          onClearAll={resetAllFilters}
          clearAllLabel={t('common.clearAll')}
        />
      </PanelCard>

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
            ) : scope.market || scope.place ? (
              <Button variant="secondary" size="sm" onClick={() => setScope({ market: '', place: '' })}>
                {t('common.showEverywhere')}
              </Button>
            ) : undefined
          }
        />
      ) : viewMode === 'kanban' ? (
        <KanbanBoard
          stages={activeStages}
          allStages={refs.pipelineStages}
          opportunities={filteredSortedOpps}
          grouping={grouping}
          sectors={refs.sectors}
          governorates={refs.regions.filter((region) => region.level === 'governorate')}
          companyGovernorate={companyGovernorate}
          countries={refs.countries}
          companyCountry={companyCountry}
          locale={locale}
          t={t}
          onSelectCompany={onSelectCompany}
          onMoveStage={(opp, stage) => void moveOpportunityToStage(opp, stage)}
          onGroupingNotice={(message) => showToast(message, 'info')}
        />

      ) : (
        <>
          <OpportunitiesTable
            rows={pagedOpps}
            stages={activeStages}
            allStages={refs.pipelineStages}
            timezone={timezone}
            locale={locale}
            t={t}
            sortBy={sortBy}
            sortDir={sortDir}
            onSort={handleSort}
            onSelectCompany={onSelectCompany}
            onMoveStage={(opp, stage) => void moveOpportunityToStage(opp, stage)}
          />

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
        <Form onSubmit={(e) => void confirmStagePrompt(e)} className="crm-form-rows">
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
          <div className="crm-row" data-justify="end">
            <Button variant="secondary" size="sm" type="button" onClick={() => setStagePrompt(null)}>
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

