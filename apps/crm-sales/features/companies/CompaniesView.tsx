import { useEffect, useMemo, useRef, useState } from 'react';
import { Grid, Page, PanelCard } from '@aqar/ui/layout';
import {
  BookmarkPlus,
  Building2,
  ChevronDown,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Filter,
  Globe,
  MessageSquare,
  Phone,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import {
  CompanySortField,
} from '../crm/company-query';
import { websiteStatusLabel } from '../crm/companyLabels';
import { formatAppError } from '@aqar/shared-utils';
import { createAbortableRequestController, createRequestSequenceGuard } from '@aqar/shared-utils';
import {
  buildCompanyExportRows,
  exportRowsToCsv,
  exportRowsToXlsx,
} from '../crm/export-utils';
import { formatDateOnly, formatNumber } from '@aqar/ui/formatting';
import { stageLabel } from '../crm/stageLabels';
import { resolveCompanyLocation } from '../crm/location';
import { buildTelUrl, buildWhatsAppUrl } from '@aqar/shared-utils';
import {
  bulkArchiveCompanies,
  bulkUpdateCompanyStage,
  createSavedView,
  deleteSavedView,
  listCompaniesPage,
  listSavedViews,
} from '../crm/crmService';
import type {
  Company,
  CompanyFilterParams,
  ReferenceDataBundle,
  SavedView,
  WebsiteStatus,
} from '../crm/types';
import { useToast } from '@aqar/ui/toast';
import { Table } from '@aqar/ui/controls';
import {
  ActiveFilterBar,
  ActiveFilterItem,
  DataPagination,
  SortableTableHead,
  SortDir,
} from '@aqar/ui/data-workspace';
import {
  Button,
  Card,
  Checkbox,
  ConfirmationDialog,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  LoadingState,
  SearchInput,
  SegmentedControl,
  Select,
  StatusText,
} from '@aqar/ui/primitives';
import { Tooltip } from '@aqar/ui';
import { PageHeader } from '@aqar/ui/page-header';
import { useScope } from '@aqar/ui/shell/scope';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';
import { PageHeaderBadge } from '@aqar/ui/page-header-badge';
import { CompanyFormDialog } from './CompanyFormDialog';

interface CompaniesViewProps {
  refs: ReferenceDataBundle;
  pageSize: number;
  timezone: string;
  initialFilters: CompanyFilterParams;
  onSelectCompany: (companyId: string) => void;
  onDataChanged: () => void;
  refreshTick: number;
}

function normalizeHttpUrl(raw: string): string {
  return raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw}`;
}

export function CompaniesView({
  refs,
  pageSize: defaultPageSize,
  timezone,
  initialFilters,
  onSelectCompany,
  onDataChanged,
  refreshTick,
}: CompaniesViewProps) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();
  const scope = useScope();

  const [viewMode, setViewMode] = useState<'table' | 'kanban'>('table');
  const [searchInput, setSearchInput] = useState(initialFilters.search ?? '');
  const [filters, setFilters] = useState<CompanyFilterParams>(initialFilters);
  const [showFilters, setShowFilters] = useState(false);

  const [sortBy, setSortBy] = useState<CompanySortField>('updatedAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize || 25);

  const [allCompanies, setAllCompanies] = useState<Company[]>([]);
  const [totalCompanyCount, setTotalCompanyCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [savedViews, setSavedViews] = useState<SavedView[]>([]);
  const [saveViewOpen, setSaveViewOpen] = useState(false);
  const [viewName, setViewName] = useState('');

  const [draggedCompanyId, setDraggedCompanyId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [bulkArchiveConfirm, setBulkArchiveConfirm] = useState(false);
  const [bulkStageCode, setBulkStageCode] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    setPageSize(defaultPageSize || 25);
  }, [defaultPageSize]);

  useEffect(() => {
    setFilters(initialFilters);
    setSearchInput(initialFilters.search ?? '');
    setPage(1);
  }, [initialFilters]);

  const [requestGuard] = useState(createRequestSequenceGuard);
  const [requestAbort] = useState(createAbortableRequestController);
  const cursorByPage = useRef(new Map<number, { sortValue: string | number | null; id: string } | null>([[1, null]]));
  const [debouncedSearch, setDebouncedSearch] = useState(searchInput);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchInput), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadCompanies = async () => {
    const signal = requestAbort.begin();
    if (!user) {
      setAllCompanies([]);
      setTotalCompanyCount(0);
      setSelectedIds([]);
      cursorByPage.current = new Map([[1, null]]);
      setError(null);
      setLoading(false);
      return;
    }
    const requestId = requestGuard.begin();
    setLoading(true);
    setError(null);
    try {
      const result = await listCompaniesPage(user.uid, {
        filters: { ...filters, ...scope, search: debouncedSearch },
        page,
        pageSize,
        sortBy,
        sortDir,
        locale,
        cursor: cursorByPage.current.get(page),
      }, signal);
      if (!requestGuard.isCurrent(requestId)) return;
      setAllCompanies(result.items);
      setTotalCompanyCount(result.totalCount);
      if (result.nextCursor) cursorByPage.current.set(page + 1, result.nextCursor);
      else cursorByPage.current.delete(page + 1);
    } catch (err) {
      if (requestGuard.isCurrent(requestId)) setError(formatAppError(err, locale));
    } finally {
      if (requestGuard.isCurrent(requestId)) setLoading(false);
    }
  };

  useEffect(() => {
    void loadCompanies();
    return () => {
      requestAbort.abort();
      requestGuard.invalidate();
    };
  }, [
    user?.uid, refreshTick, filters, scope, debouncedSearch, page, pageSize, sortBy, sortDir, locale,
  ]);

  useEffect(() => {
    let active = true;
    if (!user) {
      setSavedViews([]);
      return () => { active = false; };
    }
    void listSavedViews(user.uid)
      .then((views) => {
        if (active) setSavedViews(views);
      })
      .catch(() => {
        // Saved views are optional; the primary company list remains usable.
      });
    return () => { active = false; };
  }, [user?.uid]);

  const effectiveFilters = useMemo<CompanyFilterParams>(
    () => ({ ...filters, search: searchInput }),
    [filters, searchInput],
  );

  const filteredSortedCompanies = allCompanies;
  const totalPages = Math.max(1, Math.ceil(totalCompanyCount / pageSize));
  const currentPage = Math.min(page, totalPages);

  useEffect(() => {
    cursorByPage.current = new Map([[1, null]]);
    setPage(1);
    setSelectedIds([]);
  }, [
    debouncedSearch,
    scope,
    filters.includeDeleted,
    filters.propertyType,
    filters.areaId,
    filters.sectorId,
    filters.countryId,
    filters.governorateId,
    filters.cityId,
    filters.websiteStatus,
    filters.demoFilter,
    filters.stageCode,
    filters.tagId,
    filters.sourceId,
    filters.missingWebsite,
    filters.missingPhone,
    filters.noContactDays,
    sortBy,
    sortDir,
    pageSize,
    locale,
    refreshTick,
  ]);

  useEffect(() => {
    if (!loading && page > totalPages) setPage(totalPages);
  }, [loading, page, totalPages]);

  const pagedCompanies = filteredSortedCompanies;

  const sectorMap = useMemo(() => new Map(refs.sectors.map((s) => [s.id, s])), [refs.sectors]);

  const governorates = refs.regions.filter(
    (r) => r.level === 'governorate' && (!filters.countryId || r.countryId === filters.countryId),
  );
  const cities = refs.regions.filter(
    (r) =>
      r.level !== 'governorate' &&
      (!filters.countryId || r.countryId === filters.countryId) &&
      (!filters.governorateId || r.parentId === filters.governorateId),
  );

  const uniqueStageOptions = useMemo(() => {
    const seen = new Map<string, { code: string; label: string; position: number }>();
    const relevantStages = filters.sectorId
      ? refs.pipelineStages.filter((st) => st.sectorId === filters.sectorId)
      : refs.pipelineStages;
    const sorted = [...relevantStages].sort((a, b) => a.position - b.position);

    for (const st of sorted) {
      if (!seen.has(st.code)) {
        seen.set(st.code, {
          code: st.code,
          label: locale === 'ar' ? st.nameAr : st.nameEn,
          position: st.position,
        });
      }
    }
    return Array.from(seen.values());
  }, [refs.pipelineStages, filters.sectorId, locale]);

  const handleSort = (field: CompanySortField) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'updatedAt' || field === 'roomCount' || field === 'lastContactAt' ? 'desc' : 'asc');
    }
  };

  const toggleSelectAllPage = () => {
    const pageIds = pagedCompanies.map((c) => c.id);
    const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    if (allPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const updateFilterPatch = (patch: Partial<CompanyFilterParams>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  };

  const resetAllFilters = () => {
    setFilters({});
    setSearchInput('');
    setPage(1);
  };

  const activeFilterItems = useMemo<ActiveFilterItem[]>(() => {
    const items: ActiveFilterItem[] = [];
    if (searchInput.trim()) {
      items.push({
        key: 'search',
        label: t('common.search'),
        value: searchInput.trim(),
        onClear: () => setSearchInput(''),
      });
    }
    if (filters.sectorId) {
      const s = sectorMap.get(filters.sectorId);
      items.push({
        key: 'sectorId',
        label: t('companies.sector'),
        value: s ? (locale === 'ar' ? s.nameAr : s.nameEn) : filters.sectorId,
        onClear: () => updateFilterPatch({ sectorId: undefined }),
      });
    }
    if (filters.countryId) {
      const c = refs.countries.find((x) => x.id === filters.countryId);
      items.push({
        key: 'countryId',
        label: t('companies.country'),
        value: c ? (locale === 'ar' ? c.nameAr : c.nameEn) : filters.countryId,
        onClear: () =>
          updateFilterPatch({ countryId: undefined, governorateId: undefined, cityId: undefined }),
      });
    }
    if (filters.governorateId) {
      const g = refs.regions.find((x) => x.id === filters.governorateId);
      items.push({
        key: 'governorateId',
        label: t('companies.governorate'),
        value: g ? (locale === 'ar' ? g.nameAr : g.nameEn) : filters.governorateId,
        onClear: () => updateFilterPatch({ governorateId: undefined, cityId: undefined }),
      });
    }
    if (filters.cityId) {
      const ct = refs.regions.find((x) => x.id === filters.cityId);
      items.push({
        key: 'cityId',
        label: t('companies.city'),
        value: ct ? (locale === 'ar' ? ct.nameAr : ct.nameEn) : filters.cityId,
        onClear: () => updateFilterPatch({ cityId: undefined }),
      });
    }
    if (filters.websiteStatus) {
      items.push({
        key: 'websiteStatus',
        label: t('companies.websiteStatus'),
        value: websiteStatusLabel(filters.websiteStatus, t, locale),
        onClear: () => updateFilterPatch({ websiteStatus: '' }),
      });
    }
    if (filters.demoFilter && filters.demoFilter !== 'all') {
      items.push({
        key: 'demoFilter',
        label: t('companies.demoFilter'),
        value:
          filters.demoFilter === 'with_demo'
            ? t('companies.hasDemoOnly')
            : t('companies.noDemoOnly'),
        onClear: () => updateFilterPatch({ demoFilter: 'all' }),
      });
    }
    if (filters.stageCode) {
      const st = uniqueStageOptions.find((x) => x.code === filters.stageCode);
      items.push({
        key: 'stageCode',
        label: t('companies.stage'),
        value: st ? st.label : filters.stageCode,
        onClear: () => updateFilterPatch({ stageCode: undefined }),
      });
    }
    if (filters.tagId) {
      const tg = refs.tags.find((x) => x.id === filters.tagId);
      items.push({
        key: 'tagId',
        label: t('companies.tags'),
        value: tg ? (locale === 'ar' ? tg.nameAr : tg.nameEn) : filters.tagId,
        onClear: () => updateFilterPatch({ tagId: undefined }),
      });
    }
    if (filters.sourceId) {
      const src = refs.sources.find((x) => x.id === filters.sourceId);
      items.push({
        key: 'sourceId',
        label: t('companies.source'),
        value: src ? (locale === 'ar' ? src.nameAr : src.nameEn) : filters.sourceId,
        onClear: () => updateFilterPatch({ sourceId: undefined }),
      });
    }
    if (filters.noContactDays && filters.noContactDays > 0) {
      items.push({
        key: 'noContactDays',
        label: t('companies.noContactDays'),
        value: `≥ ${filters.noContactDays}`,
        onClear: () => updateFilterPatch({ noContactDays: null }),
      });
    }
    if (filters.missingWebsite) {
      items.push({
        key: 'missingWebsite',
        label: t('companies.websiteStatus'),
        value: t('companies.missingWebsite'),
        onClear: () => updateFilterPatch({ missingWebsite: false }),
      });
    }
    if (filters.missingPhone) {
      items.push({
        key: 'missingPhone',
        label: t('companies.phone'),
        value: t('companies.missingPhone'),
        onClear: () => updateFilterPatch({ missingPhone: false }),
      });
    }
    return items;
  }, [searchInput, filters, refs, sectorMap, uniqueStageOptions, locale, t]);

  const handleSaveView = async () => {
    if (!user || !viewName.trim()) return;
    try {
      await createSavedView(
        user.uid,
        viewName.trim(),
        'companies',
        effectiveFilters as Record<string, unknown>,
      );
      const next = await listSavedViews(user.uid);
      setSavedViews(next);
      setViewName('');
      setSaveViewOpen(false);
      showToast(locale === 'ar' ? 'تم حفظ العرض' : 'View saved');
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    }
  };

  const handleBulkArchive = async () => {
    if (!user || selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      await bulkArchiveCompanies(user.uid, user.email || user.uid, selectedIds);
      showToast(locale === 'ar' ? 'تمت أرشفة الشركات المحددة' : 'Selected companies archived');
      setBulkArchiveConfirm(false);
      onDataChanged();
      
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkStageUpdate = async (stageCode: string) => {
    if (!user || !stageCode || selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      await bulkUpdateCompanyStage(user.uid, user.email || user.uid, selectedIds, stageCode);
      showToast(locale === 'ar' ? 'تم تحديث المرحلة للمحدد' : 'Stage updated for selection');
      setBulkStageCode('');
      onDataChanged();
      
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleKanbanStageChange = async (company: Company, nextStageCode: string) => {
    if (!user || (company.currentStageCode || 'new') === nextStageCode) return;
    const prevStage = company.currentStageCode;
    // Optimistic update for snappy Kanban UX
    setAllCompanies((prev) =>
      prev.map((c) => (c.id === company.id ? { ...c, currentStageCode: nextStageCode } : c)),
    );
    try {
      await bulkUpdateCompanyStage(user.uid, user.email || user.uid, [company.id], nextStageCode);
      showToast(locale === 'ar' ? 'تم نقل الشركة للمرحلة الجديدة' : 'Company stage updated');
      onDataChanged();
    } catch (err) {
      setAllCompanies((prev) =>
        prev.map((c) => (c.id === company.id ? { ...c, currentStageCode: prevStage } : c)),
      );
      showToast(formatAppError(err, locale), 'error');
    }
  };

  const handleExport = async (format: 'csv' | 'xlsx') => {
    if (!user) return;
    setExporting(true);
    try {
      const target: Company[] = [];
      let exportPage = 1;
      let cursor: { sortValue: string | number | null; id: string } | null = null;
      let hasMore = true;
      while (hasMore) {
        const result = await listCompaniesPage(user.uid, {
          filters: { ...filters, search: debouncedSearch },
          page: exportPage,
          pageSize: 100,
          sortBy,
          sortDir,
          locale,
          cursor,
        });
        target.push(...(selectedIds.length
          ? result.items.filter((company) => selectedIds.includes(company.id))
          : result.items));
        cursor = result.nextCursor;
        hasMore = result.hasMore && cursor !== null;
        exportPage += 1;
        if (hasMore && exportPage > Math.ceil(result.totalCount / 100) + 1) {
          throw new Error('Company export pagination exceeded the expected page count.');
        }
      }

      if (target.length === 0) {
        showToast(t('common.noData'), 'error');
        return;
      }
      const rows = buildCompanyExportRows(target, refs, locale);
      const stamp = new Date().toISOString().slice(0, 10);
      if (format === 'csv') {
        exportRowsToCsv(rows, `aqarcode_companies_${stamp}.csv`);
      } else {
        exportRowsToXlsx(rows, `aqarcode_companies_${stamp}.xlsx`);
      }
      showToast(`${t('common.exportedRows')}: ${formatNumber(rows.length)}`);
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setExporting(false);
    }
  };

  const pageSelectedCount = pagedCompanies.filter((c) => selectedIds.includes(c.id)).length;
  const allPageSelected = pagedCompanies.length > 0 && pageSelectedCount === pagedCompanies.length;

  return (
    <Page>
      {/* Header */}
      <PageHeader
        title={t('companies.title')}
        subtitle={t('companies.subtitle')}
        badge={
          !loading && <PageHeaderBadge numeric>{formatNumber(totalCompanyCount)}</PageHeaderBadge>
        }
        actions={
          <PageHeaderActions>
            <SegmentedControl
              value={viewMode}
              onChange={setViewMode}
              options={[
                { value: 'table', label: t('common.viewTable') },
                { value: 'kanban', label: t('common.viewKanban') },
              ]}
            />

            <DropdownMenu>
              <DropdownMenuTrigger>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={exporting}
                  disabled={loading || totalCompanyCount === 0}
                >
                  <Download className="w-4 h-4" />
                  <span>{locale === 'ar' ? 'تصدير' : 'Export'}</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>
                  {selectedIds.length > 0
                    ? `${formatNumber(selectedIds.length)} ${t('common.selected')}`
                    : `${formatNumber(totalCompanyCount)} ${
                        locale === 'ar' ? 'سجل مصفى' : 'filtered rows'
                      }`}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => handleExport('csv')}>
                  <Download className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  <span>{t('common.exportCsv')}</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleExport('xlsx')}>
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--info-text)]" />
                  <span>{t('common.exportXlsx')}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button size="sm" onClick={() => setFormOpen(true)}>
              <Plus className="w-4 h-4" />
              <span>{t('companies.addCompany')}</span>
            </Button>
          </PageHeaderActions>
        }
      />

      {/* Search, Sort, Saved Views & Filter Toolbar */}
      <PanelCard>
        <div className="flex flex-wrap items-center gap-[var(--space-3)]">
          <SearchInput
            value={searchInput}
            onChange={setSearchInput}
            placeholder={t('common.searchPlaceholder')}
            className="w-full min-w-0 sm:w-auto sm:flex-1 sm:min-w-[var(--control-min-width)]"
          />

          <div className="flex items-center gap-[var(--space-2)]">
            <Select
              className="w-40 text-xs"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as CompanySortField)}
              aria-label={t('common.sortBy')}
            >
              <option value="updatedAt">{t('companies.sortOptions.updatedAt')}</option>
              <option value="name">{t('companies.sortOptions.name')}</option>
              <option value="stage">{t('companies.sortOptions.stage')}</option>
              <option value="location">{t('companies.sortOptions.location')}</option>
              <option value="roomCount">{t('companies.sortOptions.roomCount')}</option>
              <option value="lastContactAt">{t('companies.sortOptions.lastContactAt')}</option>
            </Select>
          </div>

          {savedViews.length > 0 && (
            <Select
              className="w-auto min-w-[var(--control-min-width)]"
              value=""
              onChange={(e) => {
                const view = savedViews.find((v) => v.id === e.target.value);
                if (view) {
                  const next = view.filters as CompanyFilterParams;
                  setFilters(next);
                  setSearchInput(next.search ?? '');
                }
              }}
            >
              <option value="">{t('companies.savedViews')}</option>
              {savedViews.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </Select>
          )}

          <Button
            variant={showFilters ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setShowFilters((v) => !v)}
          >
            <Filter className="w-4 h-4" />
            <span>{t('common.filter')}</span>
            {activeFilterItems.length > 0 && (
              <span className="font-mono-tech tabular-nums text-2xs opacity-85">
                ({activeFilterItems.length})
              </span>
            )}
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSaveViewOpen(true)}
            title={t('companies.saveView')}
          >
            <BookmarkPlus className="w-4 h-4" />
            <span className="hidden sm:inline">{t('companies.saveView')}</span>
          </Button>
        </div>

        {showFilters && (
          <Grid columns={4} density="compact" divider="top">
            <FormField label={t('companies.sector')}>
              <Select
                value={filters.sectorId ?? ''}
                onChange={(e) => updateFilterPatch({ sectorId: e.target.value || undefined })}
              >
                <option value="">{t('common.all')}</option>
                {refs.sectors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {locale === 'ar' ? s.nameAr : s.nameEn}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label={t('companies.country')}>
              <Select
                value={filters.countryId ?? ''}
                onChange={(e) =>
                  updateFilterPatch({
                    countryId: e.target.value || undefined,
                    governorateId: undefined,
                    cityId: undefined,
                  })
                }
              >
                <option value="">{t('common.all')}</option>
                {refs.countries.map((c) => (
                  <option key={c.id} value={c.id}>
                    {locale === 'ar' ? c.nameAr : c.nameEn}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label={t('companies.governorate')}>
              <Select
                value={filters.governorateId ?? ''}
                onChange={(e) =>
                  updateFilterPatch({
                    governorateId: e.target.value || undefined,
                    cityId: undefined,
                  })
                }
              >
                <option value="">{t('common.all')}</option>
                {governorates.map((g) => (
                  <option key={g.id} value={g.id}>
                    {locale === 'ar' ? g.nameAr : g.nameEn}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label={t('companies.city')}>
              <Select
                value={filters.cityId ?? ''}
                onChange={(e) => updateFilterPatch({ cityId: e.target.value || undefined })}
              >
                <option value="">{t('common.all')}</option>
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {locale === 'ar' ? c.nameAr : c.nameEn}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label={t('companies.websiteStatus')}>
              <Select
                value={filters.websiteStatus ?? ''}
                onChange={(e) =>
                  updateFilterPatch({
                    websiteStatus: (e.target.value as WebsiteStatus) || '',
                  })
                }
              >
                <option value="">{t('common.all')}</option>
                {(['none', 'outdated', 'active', 'ota_only', 'unknown'] as WebsiteStatus[]).map(
                  (st) => (
                    <option key={st} value={st}>
                      {websiteStatusLabel(st, t, locale)}
                    </option>
                  ),
                )}
              </Select>
            </FormField>

            <FormField label={t('companies.demoFilter')}>
              <Select
                value={filters.demoFilter ?? 'all'}
                onChange={(e) =>
                  updateFilterPatch({
                    demoFilter: (e.target.value as 'all' | 'with_demo' | 'without_demo') || 'all',
                  })
                }
              >
                <option value="all">{t('common.all')}</option>
                <option value="with_demo">{t('companies.hasDemoOnly')}</option>
                <option value="without_demo">{t('companies.noDemoOnly')}</option>
              </Select>
            </FormField>

            <FormField label={t('companies.stage')}>
              <Select
                value={filters.stageCode ?? ''}
                onChange={(e) => updateFilterPatch({ stageCode: e.target.value || undefined })}
              >
                <option value="">{t('common.all')}</option>
                {uniqueStageOptions.map((st) => (
                  <option key={st.code} value={st.code}>
                    {st.label}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label={t('companies.tags')}>
              <Select
                value={filters.tagId ?? ''}
                onChange={(e) => updateFilterPatch({ tagId: e.target.value || undefined })}
              >
                <option value="">{t('common.all')}</option>
                {refs.tags.map((tg) => (
                  <option key={tg.id} value={tg.id}>
                    {locale === 'ar' ? tg.nameAr : tg.nameEn}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label={t('companies.source')}>
              <Select
                value={filters.sourceId ?? ''}
                onChange={(e) => updateFilterPatch({ sourceId: e.target.value || undefined })}
              >
                <option value="">{t('common.all')}</option>
                {refs.sources.map((src) => (
                  <option key={src.id} value={src.id}>
                    {locale === 'ar' ? src.nameAr : src.nameEn}
                  </option>
                ))}
              </Select>
            </FormField>

            <FormField label={t('companies.noContactDays')}>
              <Input
                dir="ltr"
                type="number"
                min={0}
                value={filters.noContactDays ?? ''}
                onChange={(e) =>
                  updateFilterPatch({
                    noContactDays: e.target.value ? Number(e.target.value) : null,
                  })
                }
                placeholder="14"
              />
            </FormField>

            <div className="flex flex-wrap items-center gap-[var(--space-4)] sm:col-span-2 pt-[var(--space-4)]">
              <label className="crm-row text-xs text-[var(--foreground)] cursor-pointer" data-wrap="false">
                <Checkbox
                  checked={Boolean(filters.missingWebsite)}
                  onCheckedChange={(checked) => updateFilterPatch({ missingWebsite: checked })}
                />
                <span>{t('companies.missingWebsite')}</span>
              </label>

              <label className="crm-row text-xs text-[var(--foreground)] cursor-pointer" data-wrap="false">
                <Checkbox
                  checked={Boolean(filters.missingPhone)}
                  onCheckedChange={(checked) => updateFilterPatch({ missingPhone: checked })}
                />
                <span>{t('companies.missingPhone')}</span>
              </label>

              <Button variant="ghost" size="sm" onClick={resetAllFilters}>
                {t('common.resetFilters')}
              </Button>
            </div>
          </Grid>
        )}

        <ActiveFilterBar
          items={activeFilterItems}
          onClearAll={resetAllFilters}
          clearAllLabel={t('common.clearAll')}
        />

        {/* Saved view quick buttons */}
        {savedViews.length > 0 && (
          <div className="crm-row pt-[var(--space-1)] text-xs">
            {savedViews.map((sv) => (
              <div
                key={sv.id}
                className="inline-flex items-center gap-[var(--space-2)] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--canvas)] px-[var(--space-3)] py-[var(--space-1)]"
              >
                <button
                  type="button"
                  onClick={() => {
                    const f = sv.filters as CompanyFilterParams;
                    setFilters(f);
                    setSearchInput(f.search ?? '');
                  }}
                  className="text-[var(--foreground)] hover:text-[var(--accent-text)] cursor-pointer"
                >
                  {sv.name}
                </button>
                <Tooltip label={t('companies.deleteSavedView')} side="top">
                  <button
                    type="button"
                    onClick={async () => {
                      if (!user) return;
                      await deleteSavedView(user.uid, sv.id);
                      setSavedViews((prev) => prev.filter((item) => item.id !== sv.id));
                    }}
                    className="text-[var(--muted-foreground)] hover:text-[var(--error-text)] cursor-pointer"
                    aria-label={t('companies.deleteSavedView')}
                  >
                    ×
                  </button>
                </Tooltip>
              </div>
            ))}
          </div>
        )}
      </PanelCard>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="rounded-[var(--radius-card)] border border-[var(--accent)]/40 bg-[var(--surface-secondary)] px-[var(--space-4)] py-[var(--space-3)] shadow-xs flex flex-wrap items-center justify-between gap-[var(--space-3)]">
          <div className="crm-row text-xs" data-space="loose">
            <span className="font-medium font-mono-tech tabular-nums text-[var(--foreground)]">
              {formatNumber(selectedIds.length)} {t('common.selected')}
            </span>
            {pagedCompanies.some((company) => !selectedIds.includes(company.id)) && (
              <button
                type="button"
                onClick={toggleSelectAllPage}
                className="text-[var(--accent-text)] hover:underline cursor-pointer"
              >
                {locale === 'ar'
                  ? `تحديد شركات الصفحة الحالية (${formatNumber(pagedCompanies.length)})`
                  : `Select current page (${formatNumber(pagedCompanies.length)})`}
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
            >
              {t('common.clearAll')}
            </button>
          </div>
          <div className="crm-row">
            <Select
              className="w-auto min-w-[var(--control-min-width)]"
              value={bulkStageCode}
              onChange={(e) => {
                setBulkStageCode(e.target.value);
                if (e.target.value) void handleBulkStageUpdate(e.target.value);
              }}
              disabled={bulkBusy}
            >
              <option value="">{t('companies.bulkChangeStage')}</option>
              {uniqueStageOptions.map((st) => (
                <option key={st.code} value={st.code}>
                  {st.label}
                </option>
              ))}
            </Select>
            <Button
              variant="danger"
              size="sm"
              loading={bulkBusy}
              onClick={() => setBulkArchiveConfirm(true)}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('companies.bulkArchive')}</span>
            </Button>
          </div>
        </div>
      )}

      {/* List / Table / Kanban */}
      {loading ? (
        <LoadingState rows={8} />
      ) : error ? (
        <ErrorState
          message={error}
          onRetry={() => void loadCompanies()}
          retryLabel={t('common.retry')}
        />
      ) : totalCompanyCount === 0 ? (
        <EmptyState
          icon={Building2}
          title={t('common.noData')}
          action={
            activeFilterItems.length > 0 ? (
              <Button variant="secondary" size="sm" onClick={resetAllFilters}>
                {t('common.resetFilters')}
              </Button>
            ) : (
              <Button size="sm" onClick={() => setFormOpen(true)}>
                <Plus className="w-4 h-4" />
                <span>{t('companies.addCompany')}</span>
              </Button>
            )
          }
        />
      ) : viewMode === 'kanban' ? (
        /* Kanban Board grouped by Company Pipeline Stage */
        <div className="flex gap-[var(--space-3)] overflow-x-auto pb-[var(--space-3)]">
          {uniqueStageOptions.map((stage) => {
            const stageCompanies = filteredSortedCompanies.filter(
              (c) => (c.currentStageCode || 'new') === stage.code,
            );
            const totalRooms = stageCompanies.reduce((sum, c) => sum + (c.roomCount ?? 0), 0);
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
                  if (!draggedCompanyId) return;
                  const target = filteredSortedCompanies.find((c) => c.id === draggedCompanyId);
                  setDraggedCompanyId(null);
                  if (target) void handleKanbanStageChange(target, stage.code);
                }}
                className={`w-76 shrink-0 rounded-[var(--radius-card)] border bg-[var(--surface)] shadow-[var(--shadow-card)] flex flex-col max-h-[var(--dialog-max-block)] transition-colors duration-150 ${
                  isDropTarget
                    ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/25 bg-[var(--accent)]/5'
                    : 'border-[var(--border)]'
                }`}
              >
                <div className="crm-row border-b border-[var(--border)] px-[var(--space-4)] py-[var(--space-3)]" data-wrap="false" data-justify="between">
                  <span className="text-xs font-semibold text-[var(--foreground)] truncate">
                    {stage.label}
                  </span>
                  <div className="crm-row text-2xs font-mono-tech tabular-nums text-[var(--muted-foreground)] shrink-0" data-wrap="false">
                    {totalRooms > 0 && (
                      <span>
                        {formatNumber(totalRooms)} {t('companies.roomsUnit')}
                      </span>
                    )}
                    <span className="font-semibold text-[var(--foreground)]">
                      {formatNumber(stageCompanies.length)}
                    </span>
                  </div>
                </div>

                <div className="crm-stack p-[var(--space-3)] overflow-y-auto flex-1">
                  {stageCompanies.length === 0 ? (
                    <div className="py-[var(--space-8)] text-center text-2xs text-[var(--muted-foreground)]">
                      {t('common.noData')}
                    </div>
                  ) : (
                    stageCompanies.map((c) => {
                      const sector = sectorMap.get(c.sectorId);
                      const loc = resolveCompanyLocation(c, refs, locale);
                      const telUrl = buildTelUrl(c.phoneE164, c.phone);
                      const waUrl = buildWhatsAppUrl(c.phoneE164);

                      return (
                        <div
                          key={c.id}
                          draggable
                          onDragStart={() => setDraggedCompanyId(c.id)}
                          onDragEnd={() => {
                            setDraggedCompanyId(null);
                            setDragOverStage(null);
                          }}
                          className="crm-stack rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--canvas)] p-[var(--space-3)] cursor-grab active:cursor-grabbing hover:border-[var(--accent)]/50 transition-colors duration-150"
                        >
                          <button
                            type="button"
                            onClick={() => onSelectCompany(c.id)}
                            className="text-start text-xs font-semibold text-[var(--foreground)] hover:text-[var(--accent-text)] cursor-pointer block truncate w-full"
                          >
                            {c.nameAr || c.nameEn}
                          </button>

                          <div className="text-2xs text-[var(--muted-foreground)] flex flex-wrap items-center gap-x-[var(--space-2)] gap-y-[var(--space-1)]">
                            <span>{sector ? (locale === 'ar' ? sector.nameAr : sector.nameEn) : ''}</span>
                            <span>·</span>
                            <span className="truncate max-w-[var(--fact-value-width)]">{loc.hierarchyLabel}</span>
                            {c.roomCount !== null && (
                              <>
                                <span>·</span>
                                <span className="font-mono-tech tabular-nums">
                                  {formatNumber(c.roomCount)} {t('companies.roomsUnit')}
                                </span>
                              </>
                            )}
                          </div>

                          <div className="crm-row pt-[var(--space-1)] border-t border-[var(--border)]/70" data-wrap="false" data-justify="between">
                            <div className="crm-row text-2xs" data-wrap="false">
                              {telUrl && (
                                <a
                                  href={telUrl}
                                  onClick={(e) => e.stopPropagation()}
                                  className="text-[var(--muted-foreground)] hover:text-[var(--accent-text)]"
                                  title={t('companies.quickCall')}
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                </a>
                              )}
                              {waUrl && (
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="text-[var(--muted-foreground)] hover:text-[var(--accent-text)]"
                                  title={t('companies.quickWhatsApp')}
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                </a>
                              )}
                              {c.website && (
                                <a
                                  href={normalizeHttpUrl(c.website)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                                  title={t('companies.website')}
                                >
                                  <Globe className="w-3.5 h-3.5" />
                                </a>
                              )}
                              {c.demoUrl && (
                                <a
                                  href={normalizeHttpUrl(c.demoUrl)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-[var(--space-1)] font-medium text-[var(--accent-text)] hover:underline"
                                >
                                  <span>{t('companies.openDemo')}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>

                            <Select
                              className="h-7 w-28 text-2xs"
                              value={c.currentStageCode || 'new'}
                              onChange={(e) => void handleKanbanStageChange(c, e.target.value)}
                            >
                              {uniqueStageOptions.map((st) => (
                                <option key={st.code} value={st.code}>
                                  {st.label}
                                </option>
                              ))}
                            </Select>
                          </div>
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
          {/* Desktop Sortable Data Grid */}
          <div className="hidden lg:flex crm-table-workspace">
            <Table
              className="crm-uniform-table text-start text-xs"
              scroll="default"
            >
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)]">
                  <th scope="col" className="p-[var(--space-3)] w-10 text-center">
                    <Checkbox
                      checked={allPageSelected}
                      onCheckedChange={toggleSelectAllPage}
                      aria-label={locale === 'ar' ? 'تحديد كل اللي في الصفحة' : 'Select all on page'}
                    />
                  </th>
                  <SortableTableHead
                    label={locale === 'ar' ? 'الشركة' : 'Company'}
                    active={sortBy === 'name'}
                    dir={sortDir}
                    onSort={() => handleSort('name')}
                  />
                  <SortableTableHead
                    label={t('companies.sector')}
                    active={sortBy === 'sector'}
                    dir={sortDir}
                    onSort={() => handleSort('sector')}
                  />
                  <SortableTableHead
                    label={t('companies.locationHeader')}
                    active={sortBy === 'location'}
                    dir={sortDir}
                    onSort={() => handleSort('location')}
                  />
                  <SortableTableHead
                    label={t('companies.unit')}
                    active={sortBy === 'roomCount'}
                    dir={sortDir}
                    onSort={() => handleSort('roomCount')}
                  />
                  <th scope="col" className="text-start font-medium whitespace-normal">
                    {t('companies.phone')}
                  </th>
                  <SortableTableHead
                    label={t('companies.websiteStatusHeader')}
                    active={sortBy === 'websiteStatus'}
                    dir={sortDir}
                    onSort={() => handleSort('websiteStatus')}
                  />
                  <SortableTableHead
                    label={t('companies.stage')}
                    active={sortBy === 'stage'}
                    dir={sortDir}
                    onSort={() => handleSort('stage')}
                  />
                  <SortableTableHead
                    label={t('companies.followUp')}
                    active={sortBy === 'lastContactAt'}
                    dir={sortDir}
                    onSort={() => handleSort('lastContactAt')}
                  />
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {pagedCompanies.map((c) => {
                  const sector = sectorMap.get(c.sectorId);
                  const loc = resolveCompanyLocation(c, refs, locale);
                  const stageObj = refs.pipelineStages.find(
                    (st) => st.sectorId === c.sectorId && st.code === c.currentStageCode,
                  );

                  return (
                    <tr
                      key={c.id}
                      className="hover:bg-[var(--surface-muted)]/70 transition-colors duration-150"
                    >
                      <td className="p-[var(--space-3)] text-center">
                        <Checkbox
                          checked={selectedIds.includes(c.id)}
                          onCheckedChange={() => toggleSelectOne(c.id)}
                          aria-label={c.nameAr || c.nameEn || c.id}
                        />
                      </td>
                      <td className="font-medium">
                        <button
                          type="button"
                          onClick={() => onSelectCompany(c.id)}
                          className="block max-w-40 text-start text-[var(--foreground)] hover:text-[var(--accent-text)] transition-colors duration-150 cursor-pointer"
                        >
                          <div className="crm-cell-line">{c.nameAr || c.nameEn}</div>
                          {c.nameAr && c.nameEn && (
                            <div className="crm-cell-line text-2xs text-[var(--muted-foreground)]">
                              {c.nameEn}
                            </div>
                          )}
                        </button>
                      </td>
                      <td className="text-[var(--muted-foreground)]">
                        <div className="crm-cell-line max-w-28">
                          {sector ? (locale === 'ar' ? sector.nameAr : sector.nameEn) : '—'}
                        </div>
                      </td>
                      <td className="text-[var(--muted-foreground)]">
                        <div className="crm-cell-line max-w-28">{loc.hierarchyLabel}</div>
                        {loc.countryName && (
                          <div className="text-2xs text-[var(--muted-foreground)]">
                            {loc.countryName}
                          </div>
                        )}
                      </td>
                      <td className="text-[var(--muted-foreground)]">
                        <div className="crm-cell-line max-w-28">{c.propertyType || '—'}</div>
                        <div className="text-2xs font-mono-tech tabular-nums">
                          {formatNumber(c.roomCount)} {t('companies.roomsUnit')}
                        </div>
                      </td>
                      <td className="font-mono-tech tabular-nums whitespace-nowrap" dir="ltr">
                        {c.phoneE164 || c.phone || '—'}
                      </td>
                      <td>
                        <div className="flex flex-col gap-[var(--space-1)]">
                          <div className="flex items-center gap-[var(--space-2)]">
                            <StatusText
                              tone={
                                c.websiteStatus === 'active'
                                  ? 'success'
                                  : c.websiteStatus === 'none'
                                    ? 'warning'
                                    : 'neutral'
                              }
                            >
                              {websiteStatusLabel(c.websiteStatus, t, locale)}
                            </StatusText>
                            {c.website && (
                              <a
                                href={normalizeHttpUrl(c.website)}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                title={c.website}
                                className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                              >
                                <Globe className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                          {c.demoUrl && (
                            <a
                              href={normalizeHttpUrl(c.demoUrl)}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-[var(--space-1)] text-2xs font-medium text-[var(--accent-text)] hover:underline whitespace-nowrap"
                            >
                              <span>{t('companies.openDemo')}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="text-[var(--foreground)] whitespace-nowrap">
                        {stageLabel(c.currentStageCode, stageObj ? [stageObj] : [], locale)}
                      </td>
                      <td className="text-[var(--muted-foreground)]">
                        <div className="text-2xs font-mono-tech tabular-nums">
                          {formatDateOnly(c.lastContactAt, locale, timezone)}
                        </div>
                        <div className="crm-cell-line max-w-28 text-2xs">{c.nextAction || '—'}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </div>

          {/* Mobile Vertical Cards (No horizontal scrolling) */}
          <div className="crm-record-stack lg:hidden">
            {pagedCompanies.map((c) => {
              const sector = sectorMap.get(c.sectorId);
              const loc = resolveCompanyLocation(c, refs, locale);
              return (
                <Card key={c.id} className="crm-stack p-[var(--space-4)]">
                  <div className="flex items-start justify-between gap-[var(--space-2)]">
                    <button
                      type="button"
                      onClick={() => onSelectCompany(c.id)}
                      className="text-start font-semibold text-sm text-[var(--foreground)] hover:text-[var(--accent-text)] cursor-pointer"
                    >
                      {c.nameAr || c.nameEn}
                    </button>
                    <Checkbox
                      checked={selectedIds.includes(c.id)}
                      onCheckedChange={() => toggleSelectOne(c.id)}
                      aria-label={c.nameAr || c.nameEn || c.id}
                      className="mt-[var(--space-1)]"
                    />
                  </div>
                  <div className="text-xs text-[var(--muted-foreground)] flex flex-wrap items-center gap-x-[var(--space-2)] gap-y-[var(--space-1)]">
                    <span>{sector ? (locale === 'ar' ? sector.nameAr : sector.nameEn) : ''}</span>
                    <span>·</span>
                    <span>{loc.fullLabel}</span>
                    <span>·</span>
                    <StatusText
                      tone={
                        c.websiteStatus === 'active'
                          ? 'success'
                          : c.websiteStatus === 'none'
                            ? 'warning'
                            : 'neutral'
                      }
                    >
                      {websiteStatusLabel(c.websiteStatus, t, locale)}
                    </StatusText>
                    {c.demoUrl && (
                      <>
                        <span>·</span>
                        <a
                          href={normalizeHttpUrl(c.demoUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-[var(--space-1)] font-medium text-[var(--accent-text)] hover:underline"
                        >
                          <span>{t('companies.openDemo')}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-xs pt-[var(--space-1)] border-t border-[var(--border)]">
                    <span className="font-mono-tech tabular-nums text-[var(--muted-foreground)]" dir="ltr">
                      {c.phoneE164 || c.phone || '—'}
                    </span>
                    <span className="text-[var(--foreground)]">
                      {stageLabel(c.currentStageCode, refs.pipelineStages.filter((stage) => stage.sectorId === c.sectorId), locale)}
                    </span>
                  </div>
                </Card>
              );
            })}
          </div>

          <DataPagination
            page={currentPage}
            pageSize={pageSize}
            totalItems={totalCompanyCount}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            locale={locale}
          />
        </>
      )}

      <CompanyFormDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        refs={refs}
        timezone={timezone}
        onSaved={(id) => {
          onDataChanged();
          onSelectCompany(id);
        }}
      />

      <Dialog
        open={saveViewOpen}
        onClose={() => setSaveViewOpen(false)}
        title={t('companies.saveView')}
        maxWidthClass="max-w-sm"
      >
        <div className="crm-stack" data-space="relaxed">
          <FormField label={t('companies.viewName')} required>
            <Input
              autoFocus
              value={viewName}
              onChange={(e) => setViewName(e.target.value)}
            />
          </FormField>
          <div className="crm-row" data-justify="end">
            <Button variant="secondary" size="sm" onClick={() => setSaveViewOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button size="sm" onClick={() => void handleSaveView()}>
              {t('common.save')}
            </Button>
          </div>
        </div>
      </Dialog>

      <ConfirmationDialog
        open={bulkArchiveConfirm}
        onClose={() => setBulkArchiveConfirm(false)}
        onConfirm={() => void handleBulkArchive()}
        title={t('companies.confirmDeleteTitle')}
        description={t('companies.confirmDeleteDesc')}
        confirmLabel={t('common.confirm')}
        cancelLabel={t('common.cancel')}
        loading={bulkBusy}
      />
    </Page>
  );
}
