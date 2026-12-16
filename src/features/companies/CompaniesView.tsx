import { useEffect, useMemo, useState } from 'react';
import { DocumentSnapshot } from 'firebase/firestore';
import {
  BookmarkPlus,
  Building2,
  ChevronDown,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Filter,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { formatAppError } from '../../lib/errors';
import {
  buildCompanyExportRows,
  exportRowsToCsv,
  exportRowsToXlsx,
} from '../../lib/export-utils';
import { formatDateOnly, formatNumber } from '../../lib/formatting';
import { resolveCompanyLocation } from '../../lib/location';
import {
  bulkArchiveCompanies,
  bulkUpdateCompanyStage,
  createSavedView,
  deleteSavedView,
  listSavedViews,
  queryCompanies,
} from '../../services/crmService';
import type {
  Company,
  CompanyFilterParams,
  ReferenceDataBundle,
  SavedView,
  WebsiteStatus,
} from '../../types/crm';
import { useToast } from '../../components/feedback/ToastContext';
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
  Select,
  StatusText,
} from '../../components/ui/Primitives';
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

export function CompaniesView({
  refs,
  pageSize,
  timezone,
  initialFilters,
  onSelectCompany,
  onDataChanged,
  refreshTick,
}: CompaniesViewProps) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();

  const [searchInput, setSearchInput] = useState(initialFilters.search ?? '');
  const [filters, setFilters] = useState<CompanyFilterParams>(initialFilters);
  const [showFilters, setShowFilters] = useState(false);

  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cursorStack, setCursorStack] = useState<Array<DocumentSnapshot | null>>([null]);
  const [pageIndex, setPageIndex] = useState(0);
  const [hasMore, setHasMore] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [savedViews, setSavedViews] = useState<SavedView[]>([]);
  const [saveViewOpen, setSaveViewOpen] = useState(false);
  const [viewName, setViewName] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [bulkArchiveConfirm, setBulkArchiveConfirm] = useState(false);
  const [bulkStageCode, setBulkStageCode] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    setFilters(initialFilters);
    setSearchInput(initialFilters.search ?? '');
    setCursorStack([null]);
    setPageIndex(0);
  }, [initialFilters]);

  // 250ms debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((prev) => ({ ...prev, search: searchInput }));
      setCursorStack([null]);
      setPageIndex(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadCompanies = async (targetPage = pageIndex, stack = cursorStack) => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const cursor = stack[targetPage] ?? null;
      const res = await queryCompanies(user.uid, filters, pageSize, cursor, refs);
      setCompanies(res.items);
      setHasMore(res.hasMore);
      if (res.lastCursor && stack.length <= targetPage + 1) {
        setCursorStack([...stack, res.lastCursor]);
      }
      setSelectedIds([]);
    } catch (err) {
      setError(formatAppError(err, locale));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCompanies(pageIndex, cursorStack);
  }, [user?.uid, filters, pageSize, pageIndex, refreshTick]);

  useEffect(() => {
    if (!user) return;
    void listSavedViews(user.uid).then(setSavedViews).catch(() => {});
  }, [user?.uid]);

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

  const toggleSelectAll = () => {
    if (selectedIds.length === companies.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(companies.map((c) => c.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSaveView = async () => {
    if (!user || !viewName.trim()) return;
    try {
      await createSavedView(user.uid, viewName.trim(), 'companies', filters as Record<string, unknown>);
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
      void loadCompanies(0, [null]);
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
      void loadCompanies(pageIndex, cursorStack);
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleExport = async (format: 'csv' | 'xlsx') => {
    if (!user) return;
    setExporting(true);
    try {
      let target: Company[];
      if (selectedIds.length > 0) {
        target = companies.filter((c) => selectedIds.includes(c.id));
      } else if (hasMore) {
        const allFiltered = await queryCompanies(user.uid, filters, 1000, null, refs);
        target = allFiltered.items;
      } else {
        target = companies;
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

  const uniqueStageOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const st of refs.pipelineStages) {
      if (!seen.has(st.code)) {
        seen.set(st.code, locale === 'ar' ? st.nameAr : st.nameEn);
      }
    }
    return Array.from(seen.entries()).map(([code, label]) => ({ code, label }));
  }, [refs.pipelineStages, locale]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--foreground)]">
            {t('companies.title')}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">
            {t('companies.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger>
              <Button
                variant="secondary"
                size="sm"
                loading={exporting}
                disabled={loading || companies.length === 0}
              >
                <Download className="w-4 h-4" />
                <span>{locale === 'ar' ? 'تصدير' : 'Export'}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>
                {selectedIds.length > 0
                  ? `${selectedIds.length} ${t('common.selected')}`
                  : locale === 'ar'
                    ? 'تصدير النتائج المصفاة'
                    : 'Export filtered rows'}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => void handleExport('csv')}>
                <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>{t('common.exportCsv')}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void handleExport('xlsx')}>
                <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--info)]" />
                <span>{t('common.exportXlsx')}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button size="sm" onClick={() => setFormOpen(true)}>
            <Plus className="w-4 h-4" />
            <span>{t('companies.addCompany')}</span>
          </Button>
        </div>
      </div>

      {/* Search, Saved Views & Filter Toolbar */}
      <Card className="p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchInput
            value={searchInput}
            onChange={setSearchInput}
            placeholder={t('common.searchPlaceholder')}
            className="flex-1 min-w-[220px]"
          />

          {savedViews.length > 0 && (
            <Select
              className="w-auto min-w-[160px]"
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
            variant="secondary"
            size="sm"
            onClick={() => setShowFilters((v) => !v)}
          >
            <Filter className="w-4 h-4" />
            <span>{t('common.filter')}</span>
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
          <div className="pt-3 border-t border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <FormField label={t('companies.sector')}>
              <Select
                value={filters.sectorId ?? ''}
                onChange={(e) => setFilters({ ...filters, sectorId: e.target.value || undefined })}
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
                  setFilters({
                    ...filters,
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
                  setFilters({
                    ...filters,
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
                onChange={(e) => setFilters({ ...filters, cityId: e.target.value || undefined })}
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
                  setFilters({
                    ...filters,
                    websiteStatus: (e.target.value as WebsiteStatus) || '',
                  })
                }
              >
                <option value="">{t('common.all')}</option>
                {(['none', 'outdated', 'active', 'ota_only', 'unknown'] as WebsiteStatus[]).map(
                  (st) => (
                    <option key={st} value={st}>
                      {t(`companies.websiteStatuses.${st}`)}
                    </option>
                  ),
                )}
              </Select>
            </FormField>

            <FormField label={t('companies.stage')}>
              <Select
                value={filters.stageCode ?? ''}
                onChange={(e) =>
                  setFilters({ ...filters, stageCode: e.target.value || undefined })
                }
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
                onChange={(e) => setFilters({ ...filters, tagId: e.target.value || undefined })}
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
                onChange={(e) => setFilters({ ...filters, sourceId: e.target.value || undefined })}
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
                  setFilters({
                    ...filters,
                    noContactDays: e.target.value ? Number(e.target.value) : null,
                  })
                }
                placeholder="14"
              />
            </FormField>

            <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-3 pt-4">
              <label className="flex items-center gap-2 text-xs text-[var(--foreground)] cursor-pointer">
                <Checkbox
                  checked={Boolean(filters.missingWebsite)}
                  onCheckedChange={(checked) =>
                    setFilters({ ...filters, missingWebsite: checked })
                  }
                />
                <span>{t('companies.missingWebsite')}</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-[var(--foreground)] cursor-pointer">
                <Checkbox
                  checked={Boolean(filters.missingPhone)}
                  onCheckedChange={(checked) =>
                    setFilters({ ...filters, missingPhone: checked })
                  }
                />
                <span>{t('companies.missingPhone')}</span>
              </label>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFilters({});
                  setSearchInput('');
                }}
              >
                {t('common.resetFilters')}
              </Button>
            </div>
          </div>
        )}

        {/* Saved view quick chips */}
        {savedViews.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            {savedViews.map((sv) => (
              <div
                key={sv.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--canvas)] px-2.5 py-1"
              >
                <button
                  type="button"
                  onClick={() => {
                    const f = sv.filters as CompanyFilterParams;
                    setFilters(f);
                    setSearchInput(f.search ?? '');
                  }}
                  className="text-[var(--foreground)] hover:text-[var(--accent)] cursor-pointer"
                >
                  {sv.name}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (!user) return;
                    await deleteSavedView(user.uid, sv.id);
                    setSavedViews((prev) => prev.filter((item) => item.id !== sv.id));
                  }}
                  className="text-[var(--muted-foreground)] hover:text-[var(--error)] cursor-pointer"
                  aria-label="Delete saved view"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--surface-secondary)] px-4 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-medium font-mono-tech tabular-nums text-[var(--foreground)]">
            {selectedIds.length} {t('common.selected')}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              className="w-auto min-w-[160px]"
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

      {/* List / Table */}
      {loading ? (
        <LoadingState rows={8} />
      ) : error ? (
        <ErrorState
          message={error}
          onRetry={() => void loadCompanies(pageIndex, cursorStack)}
          retryLabel={t('common.retry')}
        />
      ) : companies.length === 0 ? (
        <EmptyState
          icon={Building2}
          title={t('common.noData')}
          action={
            <Button size="sm" onClick={() => setFormOpen(true)}>
              <Plus className="w-4 h-4" />
              <span>{t('companies.addCompany')}</span>
            </Button>
          }
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden lg:block rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)] overflow-x-auto">
            <table className="w-full text-start border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)]">
                  <th className="p-3 w-10 text-center">
                    <Checkbox
                      checked={selectedIds.length === companies.length && companies.length > 0}
                      onCheckedChange={toggleSelectAll}
                      aria-label="Select all"
                    />
                  </th>
                  <th className="py-2.5 px-3 text-start font-medium">{locale === 'ar' ? 'الشركة' : 'Company'}</th>
                  <th className="py-2.5 px-3 text-start font-medium">{t('companies.sector')}</th>
                  <th className="py-2.5 px-3 text-start font-medium">{t('companies.governorate')} · {t('companies.city')}</th>
                  <th className="py-2.5 px-3 text-start font-medium">{t('companies.propertyType')}</th>
                  <th className="py-2.5 px-3 text-end font-medium">{t('companies.roomCount')}</th>
                  <th className="py-2.5 px-3 text-start font-medium">{t('companies.phone')}</th>
                  <th className="py-2.5 px-3 text-start font-medium">{t('companies.websiteStatus')}</th>
                  <th className="py-2.5 px-3 text-start font-medium">{t('companies.stage')}</th>
                  <th className="py-2.5 px-3 text-start font-medium">{t('companies.lastContact')}</th>
                  <th className="py-2.5 px-3 text-start font-medium">{t('companies.nextAction')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {companies.map((c) => {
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
                      <td className="p-3 text-center">
                        <Checkbox
                          checked={selectedIds.includes(c.id)}
                          onCheckedChange={() => toggleSelectOne(c.id)}
                          aria-label={c.nameAr || c.nameEn || c.id}
                        />
                      </td>
                      <td className="py-2.5 px-3 font-medium">
                        <button
                          type="button"
                          onClick={() => onSelectCompany(c.id)}
                          className="text-start text-[var(--foreground)] hover:text-[var(--accent)] transition-colors duration-150 cursor-pointer"
                        >
                          <div>{c.nameAr || c.nameEn}</div>
                          {c.nameAr && c.nameEn && (
                            <div className="text-[11px] text-[var(--muted-foreground)]">
                              {c.nameEn}
                            </div>
                          )}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-[var(--muted-foreground)] whitespace-nowrap">
                        {sector ? (locale === 'ar' ? sector.nameAr : sector.nameEn) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--muted-foreground)]">
                        <div>{loc.hierarchyLabel}</div>
                        {loc.countryName && (
                          <div className="text-[11px] text-[var(--muted-foreground)]/75">
                            {loc.countryName}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--muted-foreground)]">
                        {c.propertyType || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                        {formatNumber(c.roomCount)}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech tabular-nums" dir="ltr">
                        {c.phoneE164 || c.phone || '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusText
                          tone={
                            c.websiteStatus === 'active'
                              ? 'success'
                              : c.websiteStatus === 'none'
                                ? 'warning'
                                : 'neutral'
                          }
                        >
                          {t(`companies.websiteStatuses.${c.websiteStatus}`)}
                        </StatusText>
                        {c.demoUrl && (
                          <div>
                            <a
                              href={
                                c.demoUrl.startsWith('http://') || c.demoUrl.startsWith('https://')
                                  ? c.demoUrl
                                  : `https://${c.demoUrl}`
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline whitespace-nowrap"
                            >
                              <span>{t('companies.openDemo')}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--foreground)] whitespace-nowrap">
                        {stageObj
                          ? locale === 'ar'
                            ? stageObj.nameAr
                            : stageObj.nameEn
                          : c.currentStageCode || '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech tabular-nums text-[var(--muted-foreground)] whitespace-nowrap">
                        {formatDateOnly(c.lastContactAt, locale, timezone)}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--muted-foreground)] max-w-[180px] truncate">
                        {c.nextAction || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Vertical Cards (No horizontal scrolling) */}
          <div className="lg:hidden space-y-2.5">
            {companies.map((c) => {
              const sector = sectorMap.get(c.sectorId);
              const loc = resolveCompanyLocation(c, refs, locale);
              return (
                <Card key={c.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectCompany(c.id)}
                      className="text-start font-semibold text-sm text-[var(--foreground)] hover:text-[var(--accent)] cursor-pointer"
                    >
                      {c.nameAr || c.nameEn}
                    </button>
                    <Checkbox
                      checked={selectedIds.includes(c.id)}
                      onCheckedChange={() => toggleSelectOne(c.id)}
                      aria-label={c.nameAr || c.nameEn || c.id}
                      className="mt-0.5"
                    />
                  </div>
                  <div className="text-xs text-[var(--muted-foreground)] flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>{sector ? (locale === 'ar' ? sector.nameAr : sector.nameEn) : ''}</span>
                    <span>·</span>
                    <span>{loc.fullLabel}</span>
                    <span>·</span>
                    <StatusText
                      tone={c.websiteStatus === 'active' ? 'success' : c.websiteStatus === 'none' ? 'warning' : 'neutral'}
                    >
                      {t(`companies.websiteStatuses.${c.websiteStatus}`)}
                    </StatusText>
                    {c.demoUrl && (
                      <>
                        <span>·</span>
                        <a
                          href={
                            c.demoUrl.startsWith('http://') || c.demoUrl.startsWith('https://')
                              ? c.demoUrl
                              : `https://${c.demoUrl}`
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:underline"
                        >
                          <span>{t('companies.openDemo')}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-[var(--border)]">
                    <span className="font-mono-tech tabular-nums text-[var(--muted-foreground)]" dir="ltr">
                      {c.phoneE164 || c.phone || '—'}
                    </span>
                    <span className="text-[var(--foreground)]">
                      {c.currentStageCode || 'new'}
                    </span>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between pt-2 text-xs text-[var(--muted-foreground)]">
            <span className="font-mono-tech tabular-nums">
              {t('common.page')} {pageIndex + 1} · {companies.length} {t('common.total')}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={pageIndex === 0}
                onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
              >
                {t('common.previous')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!hasMore}
                onClick={() => setPageIndex((p) => p + 1)}
              >
                {t('common.next')}
              </Button>
            </div>
          </div>
        </>
      )}

      <CompanyFormDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        refs={refs}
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
        <div className="space-y-4">
          <FormField label={t('companies.viewName')} required>
            <Input
              autoFocus
              value={viewName}
              onChange={(e) => setViewName(e.target.value)}
            />
          </FormField>
          <div className="flex justify-end gap-2">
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
    </div>
  );
}
