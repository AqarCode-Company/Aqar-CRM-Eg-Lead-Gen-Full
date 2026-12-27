import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchCompanyCard } from '@aqar/api-client';
import { ClientName } from '@aqar/ui/shell';
import { Grid, Page, PanelCard } from '@aqar/ui/layout';
import { motion } from 'motion/react';
import {
  Download,
  Mail,
  MessageSquare,
  Phone,
  Users,
} from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { formatAppError } from '@aqar/shared-utils';
import { createAbortableRequestController, createRequestSequenceGuard } from '@aqar/shared-utils';
import { buildContactExportRows, exportRowsToCsv } from '../crm/export-utils';
import { formatNumber, formatVisibleOfTotal } from '@aqar/ui/formatting';
import { buildTelUrl, buildWhatsAppUrl } from '@aqar/shared-utils';
import { listContactsPage } from '../crm/crmService';
import type { Contact } from '../crm/types';
import { useToast } from '@aqar/ui/toast';
import { Tooltip } from '@aqar/ui';
import {
  SPRING_LIFT,
  enterFrom,
  enterFromReduced,
  shadowLayer,
  useMotionPrefs,
} from '@aqar/ui';
import {
  ActiveFilterBar,
  ActiveFilterItem,
  DataPagination,
  SortableTableHead,
  SortDir,
} from '@aqar/ui/data-workspace';
import { Table } from '@aqar/ui/controls';
import {
  Button,
  Card,
  Checkbox,
  EmptyState,
  ErrorState,
  LoadingState,
  SearchInput,
  SegmentedControl,
  Select,
} from '@aqar/ui/primitives';
import { PageHeader } from '@aqar/ui/page-header';
import { setScope, useScope } from '@aqar/ui/shell/scope';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';
import { PageHeaderBadge } from '@aqar/ui/page-header-badge';

interface ContactsViewProps {
  onSelectCompany: (companyId: string) => void;
  refreshTick: number;
}

type ContactSortField = 'updatedAt' | 'fullName' | 'companyName' | 'jobTitle';

export function ContactsView({ onSelectCompany, refreshTick }: ContactsViewProps) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();
  const scope = useScope();

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [totalContacts, setTotalContacts] = useState(0);
  const [companyNameMap, setCompanyNameMap] = useState<Map<string, string>>(new Map());
  const [viewMode, setViewMode] = useState<'table' | 'cards'>(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(max-width: 39.99rem)').matches ? 'cards' : 'table',
  );

  const [search, setSearch] = useState('');
  const [langFilter, setLangFilter] = useState<'' | 'ar' | 'en'>('');
  const [whatsappOnly, setWhatsappOnly] = useState(false);
  const [primaryOnly, setPrimaryOnly] = useState(false);

  const [sortBy, setSortBy] = useState<ContactSortField>('updatedAt');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [requestGuard] = useState(createRequestSequenceGuard);
  const [requestAbort] = useState(createAbortableRequestController);
  const cursorByPage = useRef(new Map<number, { sortValue: string | null; id: string } | null>([[1, null]]));

  const load = async () => {
    const signal = requestAbort.begin();
    if (!user) {
      setContacts([]);
      setCompanyNameMap(new Map());
      setTotalContacts(0);
      setLoading(false);
      return;
    }
    const requestId = requestGuard.begin();
    setLoading(true);
    setError(null);
    try {
      const result = await listContactsPage(user.uid, {
        ...scope,
        page,
        pageSize,
        search,
        langFilter,
        whatsappOnly,
        primaryOnly,
        sortBy,
        sortDir,
        cursor: cursorByPage.current.get(page),
      }, signal);
      if (!requestGuard.isCurrent(requestId)) return;
      if (result.nextCursor) cursorByPage.current.set(page + 1, result.nextCursor);
      else cursorByPage.current.delete(page + 1);
      setContacts(result.items);
      setTotalContacts(result.totalCount);
      setCompanyNameMap(new Map(Object.entries(result.companyNames)));
      const lastPage = Math.max(1, Math.ceil(result.totalCount / pageSize));
      if (page > lastPage) setPage(lastPage);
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
  }, [user?.uid, refreshTick, scope, page, pageSize, search, langFilter, whatsappOnly, primaryOnly, sortBy, sortDir]);

  const filteredSorted = contacts;
  const totalPages = Math.max(1, Math.ceil(totalContacts / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedContacts = contacts;

  useEffect(() => {
    cursorByPage.current = new Map([[1, null]]);
    setPage(1);
  }, [scope, search, langFilter, whatsappOnly, primaryOnly, sortBy, sortDir, pageSize]);

  const handleSort = (field: ContactSortField) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'updatedAt' ? 'desc' : 'asc');
    }
  };

  const resetFilters = () => {
    setSearch('');
    setLangFilter('');
    setWhatsappOnly(false);
    setPrimaryOnly(false);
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
    if (langFilter) {
      items.push({
        key: 'lang',
        label: t('contacts.preferredLanguage'),
        value: langFilter === 'ar' ? t('common.arabic') : t('common.english'),
        onClear: () => setLangFilter(''),
      });
    }
    if (whatsappOnly) {
      items.push({
        key: 'wa',
        label: 'WhatsApp',
        value: t('contacts.hasWhatsapp'),
        onClear: () => setWhatsappOnly(false),
      });
    }
    if (primaryOnly) {
      items.push({
        key: 'primary',
        label: t('contacts.isPrimary'),
        value: t('common.yes'),
        onClear: () => setPrimaryOnly(false),
      });
    }
    return items;
  }, [search, langFilter, whatsappOnly, primaryOnly, t]);

  const handleExportCsv = async () => {
    if (!user) return;
    try {
      const allItems: Contact[] = [];
      const allCompanyNames = new Map<string, string>();
      let exportPage = 1;
      let total = 0;
      let cursor: { sortValue: string | null; id: string } | null = null;
      let hasMore = true;
      while (hasMore) {
        const result = await listContactsPage(user.uid, {
          ...scope,
          page: exportPage,
          pageSize: 100,
          search,
          langFilter,
          whatsappOnly,
          primaryOnly,
          sortBy,
          sortDir,
          cursor,
        });
        allItems.push(...result.items);
        for (const [companyId, name] of Object.entries(result.companyNames)) {
          allCompanyNames.set(companyId, name);
        }
        total = result.totalCount;
        hasMore = result.hasMore && result.nextCursor !== null;
        cursor = result.nextCursor;
        exportPage += 1;
        if (exportPage > Math.ceil(total / 100) + 1) {
          throw new Error('Contact export pagination exceeded the expected page count.');
        }
      }

      if (allItems.length === 0) {
        showToast(t('common.noData'), 'error');
        return;
      }
      const rows = buildContactExportRows(allItems, allCompanyNames, locale);
      const stamp = new Date().toISOString().slice(0, 10);
      exportRowsToCsv(rows, `aqarcode_contacts_${stamp}.csv`);
      showToast(`${t('common.exportedRows')}: ${formatNumber(rows.length)}`);
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    }
  };

  return (
    <Page>
      <PageHeader
        title={t('contacts.title')}
        subtitle={t('contacts.subtitle')}
        badge={
          !loading && (
            <PageHeaderBadge numeric>
              {formatVisibleOfTotal(filteredSorted.length, totalContacts)}
            </PageHeaderBadge>
          )
        }
        actions={
          <PageHeaderActions>
            <SegmentedControl
              value={viewMode}
              onChange={setViewMode}
              options={[
                { value: 'table', label: t('common.viewTable') },
                { value: 'cards', label: t('common.viewCards') },
              ]}
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={loading || filteredSorted.length === 0}
              onClick={handleExportCsv}
            >
              <Download className="w-4 h-4" />
              <span>{t('common.exportCsv')}</span>
            </Button>
          </PageHeaderActions>
        }
      />

      <PanelCard>
        <div className="crm-filter-grid">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={t('common.search')}
            className="crm-filter-search w-full min-w-0"
          />

          <Select
            className="w-full min-w-0 text-xs"
            value={langFilter}
            onChange={(e) => setLangFilter((e.target.value as 'ar' | 'en') || '')}
            aria-label={t('contacts.preferredLanguage')}
          >
            <option value="">{t('common.allLanguages')}</option>
            <option value="ar">{t('common.arabic')}</option>
            <option value="en">{t('common.english')}</option>
          </Select>

          <label className="inline-flex items-center gap-[var(--space-2)] text-xs text-[var(--foreground)] cursor-pointer px-[var(--space-2)]">
            <Checkbox
              checked={whatsappOnly}
              onCheckedChange={setWhatsappOnly}
              aria-label={t('contacts.hasWhatsapp')}
            />
            <span>{t('contacts.hasWhatsapp')}</span>
          </label>

          <label className="inline-flex items-center gap-[var(--space-2)] text-xs text-[var(--foreground)] cursor-pointer px-[var(--space-2)]">
            <Checkbox
              checked={primaryOnly}
              onCheckedChange={setPrimaryOnly}
              aria-label={t('contacts.isPrimary')}
            />
            <span>{t('contacts.isPrimary')}</span>
          </label>

          <div className="flex min-w-0 items-center gap-[var(--space-2)]">
            <Select
              className="w-full min-w-0 text-xs"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ContactSortField)}
              aria-label={t('common.sortBy')}
            >
              <option value="updatedAt">{t('common.updatedAt')}</option>
              <option value="fullName">{t('contacts.fullName')}</option>
              <option value="companyName">{locale === 'ar' ? 'الشركة' : 'Company'}</option>
              <option value="jobTitle">{t('contacts.jobTitle')}</option>
            </Select>
          </div>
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
          icon={Users}
          title={t('common.noData')}
          action={
            activeFilterItems.length > 0 ? (
              <Button variant="secondary" size="sm" onClick={resetFilters}>
                {t('common.resetFilters')}
              </Button>
            ) : scope.market || scope.place ? (
              <Button variant="secondary" size="sm" onClick={() => setScope({ market: '', place: '' })}>
                {t('common.showEverywhere')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {viewMode === 'table' ? (
            <div className="crm-table-workspace">
              <Table className="crm-uniform-table crm-cell-pad text-start text-xs" minInline="narrow" scroll="default">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)]">
                      <SortableTableHead
                        label={t('contacts.fullName')}
                        active={sortBy === 'fullName'}
                        dir={sortDir}
                        onSort={() => handleSort('fullName')}
                      />
                      <SortableTableHead
                        label={t('contacts.jobTitle')}
                        active={sortBy === 'jobTitle'}
                        dir={sortDir}
                        onSort={() => handleSort('jobTitle')}
                      />
                      <SortableTableHead
                        label={locale === 'ar' ? 'الشركة' : 'Company'}
                        active={sortBy === 'companyName'}
                        dir={sortDir}
                        onSort={() => handleSort('companyName')}
                      />
                      <th scope="col" className="py-[var(--space-3)] text-start font-medium whitespace-nowrap">
                        {t('companies.phone')}
                      </th>
                      <th scope="col" className="py-[var(--space-3)] text-start font-medium whitespace-nowrap">
                        {t('companies.email')}
                      </th>
                      <th scope="col" className="py-[var(--space-3)] text-start font-medium whitespace-nowrap">
                        {t('contacts.preferredLanguage')}
                      </th>
                      <th scope="col" className="py-[var(--space-3)] text-end font-medium whitespace-nowrap">
                        {t('common.actions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {pagedContacts.map((ct) => {
                      const telUrl = buildTelUrl(ct.phoneE164, ct.phone);
                      const waUrl = ct.hasWhatsapp ? buildWhatsAppUrl(ct.phoneE164) : null;
                      const companyLabel = companyNameMap.get(ct.companyId);

                      return (
                        <tr key={ct.id} className="hover:bg-[var(--surface-muted)]/70 transition-colors">
                          <td className="py-[var(--space-3)] font-medium">
                            <button
                              type="button"
                              onClick={() => onSelectCompany(ct.companyId)}
                              className="crm-cell-line max-w-40 text-start text-[var(--foreground)] hover:text-[var(--accent-text)] cursor-pointer"
                            >
                              {ct.fullName}
                              {ct.isPrimary && (
                                <span className="block text-2xs font-normal text-[var(--accent-text)]">
                                  {t('contacts.isPrimary')}
                                </span>
                              )}
                            </button>
                          </td>
                          <td className="py-[var(--space-3)] text-[var(--muted-foreground)]">
                            <span className="crm-cell-line max-w-28">{ct.jobTitle || '—'}</span>
                          </td>
                          <td className="py-[var(--space-3)]">
                            <ClientName companyId={ct.companyId} name={companyLabel || ct.companyId} load={fetchCompanyCard} onOpen={onSelectCompany} className="crm-cell-line max-w-40 text-start text-[var(--foreground)] hover:text-[var(--accent-text)] cursor-pointer" />
                          </td>
                          <td className="py-[var(--space-3)] whitespace-nowrap">
                            <bdi dir="ltr" className="font-mono-tech tabular-nums">{ct.phoneE164 || ct.phone || '—'}</bdi>
                          </td>
                          <td className="py-[var(--space-3)] text-[var(--muted-foreground)]">
                            <span className="crm-cell-line max-w-60" title={ct.email || undefined}>
                              <bdi dir="ltr">{ct.email || '—'}</bdi>
                            </span>
                          </td>
                          <td className="py-[var(--space-3)] text-[var(--muted-foreground)]">
                            {ct.preferredLanguage === 'en' ? t('common.english') : t('common.arabic')}
                          </td>
                          <td className="py-[var(--space-3)]">
                            <div className="flex items-center justify-end gap-[var(--space-2)]">
                              {telUrl && (
                                <Tooltip label={t('contacts.callNow')} side="top">
                                  <a
                                    href={telUrl}
                                    aria-label={t('contacts.callNow')}
                                    className="crm-tile crm-tile-tight"
                                  >
                                    <Phone className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                                  </a>
                                </Tooltip>
                              )}
                              {waUrl && (
                                <Tooltip label={t('contacts.whatsappOpen')} side="top">
                                  <a
                                    href={waUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={t('contacts.whatsappOpen')}
                                    className="crm-tile crm-tile-tight"
                                  >
                                    <MessageSquare className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                                  </a>
                                </Tooltip>
                              )}
                              {ct.email && (
                                <Tooltip label={ct.email} side="top">
                                  <a
                                    href={`mailto:${encodeURIComponent(ct.email)}`}
                                    aria-label={ct.email}
                                    className="crm-tile crm-tile-tight"
                                  >
                                    <Mail className="w-3.5 h-3.5 text-[var(--muted-foreground)]" />
                                  </a>
                                </Tooltip>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
              </Table>
            </div>
          ) : (
            <Grid columns={3} density="compact">
              {pagedContacts.map((ct) => (
                <ContactGridCard
                  key={ct.id}
                  contact={ct}
                  companyLabel={companyNameMap.get(ct.companyId)}
                  t={t}
                  onSelectCompany={onSelectCompany}
                />
              ))}
            </Grid>
          )}

          <DataPagination
            page={currentPage}
            pageSize={pageSize}
            totalItems={totalContacts}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            locale={locale}
          />
        </>
      )}
    </Page>
  );
}

/**
 * A contact in the card grid. The card lifts slightly on hover (spring, hover-capable
 * pointers only), its shadow fades in rather than jumping, and the call/WhatsApp
 * actions name themselves in a tooltip on hover and on keyboard focus.
 */
export function ContactGridCard({
  contact,
  companyLabel,
  t,
  onSelectCompany,
}: {
  contact: Contact;
  companyLabel: string | undefined;
  t: (path: string) => string;
  onSelectCompany: (companyId: string) => void;
}) {
  const { reduce, hoverEnabled } = useMotionPrefs();
  const [active, setActive] = useState(false);
  const telUrl = buildTelUrl(contact.phoneE164, contact.phone);
  const waUrl = contact.hasWhatsapp ? buildWhatsAppUrl(contact.phoneE164) : null;

  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={reduce ? enterFromReduced : enterFrom}
      whileHover={hoverEnabled ? { y: -2, scale: 1.004, transition: SPRING_LIFT } : undefined}
      onPointerEnter={() => setActive(true)}
      onPointerLeave={() => setActive(false)}
      onFocusCapture={() => setActive(true)}
      onBlurCapture={() => setActive(false)}
      className="relative"
    >
      <motion.span
        aria-hidden="true"
        initial="rest"
        animate={active && hoverEnabled ? 'hover' : 'rest'}
        variants={shadowLayer}
        className="pointer-events-none absolute inset-[var(--space-0)] rounded-[var(--radius-card)] shadow-[var(--shadow-popover)]"
      />
      <Card className="relative p-[var(--space-4)] flex items-start justify-between gap-[var(--space-3)] h-full">
        <div className="space-y-[var(--space-1)] min-w-0">
          <button
            type="button"
            onClick={() => onSelectCompany(contact.companyId)}
            className="text-sm font-semibold text-[var(--foreground)] hover:text-[var(--accent-text)] text-start truncate block cursor-pointer"
          >
            {contact.fullName}
          </button>
          <div className="text-xs text-[var(--muted-foreground)] truncate">
            {contact.jobTitle || '—'}
            {companyLabel ? ` · ${companyLabel}` : ''}
            {contact.isPrimary ? ` · ${t('contacts.isPrimary')}` : ''}
          </div>
          <div
            className="text-xs font-mono-tech tabular-nums text-[var(--muted-foreground)]"
            dir="ltr"
          >
            {contact.phoneE164 || contact.phone || '—'}
          </div>
        </div>
        <div className="flex items-center gap-[var(--space-2)] shrink-0">
          {telUrl && (
            <Tooltip label={t('contacts.callNow')}>
              <a
                href={telUrl}
                aria-label={t('contacts.callNow')}
                className="crm-tile inline-flex"
              >
                <Phone className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              </a>
            </Tooltip>
          )}
          {waUrl && (
            <Tooltip label={t('contacts.whatsappOpen')}>
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t('contacts.whatsappOpen')}
                className="crm-tile inline-flex"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[var(--accent-text)]" aria-hidden="true" />
              </a>
            </Tooltip>
          )}
        </div>
      </Card>
    </motion.div>
  );
}
