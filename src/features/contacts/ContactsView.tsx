import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Download,
  Mail,
  MessageSquare,
  Phone,
  Users,
} from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { formatAppError } from '../../lib/errors';
import { createRequestSequenceGuard } from '../../lib/requestSequence';
import { buildContactExportRows, exportRowsToCsv } from '../../lib/export-utils';
import { formatNumber, formatVisibleOfTotal } from '../../lib/formatting';
import { matchesNormalizedQuery } from '../../lib/normalization';
import { buildTelUrl, buildWhatsAppUrl } from '../../lib/phone';
import { countContacts, listCompaniesByIds, listContacts } from '../../services/crmService';
import type { Contact } from '../../types/crm';
import { useToast } from '../../components/feedback/ToastContext';
import { Tooltip } from '../../components/ui/Tooltip';
import {
  DURATION,
  SPRING_LIFT,
  enterFrom,
  enterFromReduced,
  shadowLayer,
  useMotionPrefs,
} from '../../lib/motion';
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
  Checkbox,
  EmptyState,
  ErrorState,
  LoadingState,
  SearchInput,
  SegmentedControl,
  Select,
} from '../../components/ui/Primitives';

interface ContactsViewProps {
  onSelectCompany: (companyId: string) => void;
  refreshTick: number;
}

type ContactSortField = 'updatedAt' | 'fullName' | 'companyName' | 'jobTitle';

export function ContactsView({ onSelectCompany, refreshTick }: ContactsViewProps) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [totalContacts, setTotalContacts] = useState(0);
  const [companyNameMap, setCompanyNameMap] = useState<Map<string, string>>(new Map());
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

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

  const load = async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    const requestId = requestGuard.begin();
    setLoading(true);
    setError(null);
    try {
      const [items, counted] = await Promise.all([
        listContacts(user.uid, 500),
        countContacts(user.uid),
      ]);
      if (!requestGuard.isCurrent(requestId)) return;
      setTotalContacts(counted);
      const relatedCompanies = await listCompaniesByIds(
        user.uid,
        Array.from(new Set(items.map((contact) => contact.companyId))),
      );
      if (!requestGuard.isCurrent(requestId)) return;
      const nameMap = new Map<string, string>();
      for (const company of relatedCompanies) {
        nameMap.set(company.id, company.nameAr || company.nameEn || company.id);
      }
      setCompanyNameMap(nameMap);
      setContacts(items);
    } catch (err) {
      if (requestGuard.isCurrent(requestId)) setError(formatAppError(err, locale));
    } finally {
      if (requestGuard.isCurrent(requestId)) setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    return () => requestGuard.invalidate();
  }, [user?.uid, refreshTick]);

  const filteredSorted = useMemo(() => {
    const filtered = contacts.filter((c) => {
      if (langFilter && c.preferredLanguage !== langFilter) return false;
      if (whatsappOnly && !c.hasWhatsapp) return false;
      if (primaryOnly && !c.isPrimary) return false;
      if (search.trim()) {
        const companyName = companyNameMap.get(c.companyId) ?? '';
        const hay = `${c.fullName} ${c.jobTitle ?? ''} ${companyName} ${c.phone ?? ''} ${c.phoneE164 ?? ''} ${c.email ?? ''}`;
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
        case 'fullName':
          return collator.compare(a.fullName, b.fullName) * dirMul;
        case 'companyName':
          return (
            collator.compare(
              companyNameMap.get(a.companyId) ?? '',
              companyNameMap.get(b.companyId) ?? '',
            ) * dirMul
          );
        case 'jobTitle':
          return collator.compare(a.jobTitle ?? '', b.jobTitle ?? '') * dirMul;
        case 'updatedAt':
        default: {
          const ta = a.updatedAt?.getTime() ?? a.createdAt?.getTime() ?? 0;
          const tb = b.updatedAt?.getTime() ?? b.createdAt?.getTime() ?? 0;
          return (ta - tb) * dirMul;
        }
      }
    });
  }, [contacts, companyNameMap, search, langFilter, whatsappOnly, primaryOnly, sortBy, sortDir, locale]);

  useEffect(() => {
    setPage(1);
  }, [search, langFilter, whatsappOnly, primaryOnly, sortBy, sortDir, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredSorted.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedContacts = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredSorted.slice(start, start + pageSize);
  }, [filteredSorted, currentPage, pageSize]);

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

  const handleExportCsv = () => {
    if (filteredSorted.length === 0) {
      showToast(t('common.noData'), 'error');
      return;
    }
    const rows = buildContactExportRows(filteredSorted, companyNameMap, locale);
    const stamp = new Date().toISOString().slice(0, 10);
    exportRowsToCsv(rows, `aqarcode_contacts_${stamp}.csv`);
    showToast(`${t('common.exportedRows')}: ${formatNumber(rows.length)}`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h1 className="text-xl font-semibold text-[var(--foreground)]">{t('contacts.title')}</h1>
            {!loading && (
              <span className="text-xs font-mono-tech tabular-nums text-[var(--muted-foreground)]">
                ({formatVisibleOfTotal(filteredSorted.length, totalContacts)})
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">{t('contacts.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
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
        </div>
      </div>

      <Card className="p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={t('common.search')}
            className="w-full min-w-0 sm:w-auto sm:flex-1 sm:min-w-[220px]"
          />

          <Select
            className="w-36 text-xs"
            value={langFilter}
            onChange={(e) => setLangFilter((e.target.value as 'ar' | 'en') || '')}
            aria-label={t('contacts.preferredLanguage')}
          >
            <option value="">{t('common.allLanguages')}</option>
            <option value="ar">{t('common.arabic')}</option>
            <option value="en">{t('common.english')}</option>
          </Select>

          <label className="inline-flex items-center gap-2 text-xs text-[var(--foreground)] cursor-pointer px-2">
            <Checkbox checked={whatsappOnly} onCheckedChange={setWhatsappOnly} />
            <span>{t('contacts.hasWhatsapp')}</span>
          </label>

          <label className="inline-flex items-center gap-2 text-xs text-[var(--foreground)] cursor-pointer px-2">
            <Checkbox checked={primaryOnly} onCheckedChange={setPrimaryOnly} />
            <span>{t('contacts.isPrimary')}</span>
          </label>

          <div className="flex items-center gap-1.5">
            <Select
              className="w-36 text-xs"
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
      </Card>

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
            ) : undefined
          }
        />
      ) : (
        <>
          {viewMode === 'table' ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)] overflow-x-auto">
              <table className="w-full text-start border-collapse text-xs">
                <thead className="bg-[var(--surface-secondary)]/70">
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
                    <th scope="col" className="py-2.5 px-3 text-start font-medium whitespace-nowrap">
                      {t('companies.phone')}
                    </th>
                    <th scope="col" className="py-2.5 px-3 text-start font-medium whitespace-nowrap">
                      {t('companies.email')}
                    </th>
                    <th scope="col" className="py-2.5 px-3 text-start font-medium whitespace-nowrap">
                      {t('contacts.preferredLanguage')}
                    </th>
                    <th scope="col" className="py-2.5 px-3 text-end font-medium whitespace-nowrap">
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
                        <td className="py-2.5 px-3 font-medium">
                          <button
                            type="button"
                            onClick={() => onSelectCompany(ct.companyId)}
                            className="text-start text-[var(--foreground)] hover:text-[var(--accent)] cursor-pointer"
                          >
                            {ct.fullName}
                            {ct.isPrimary && (
                              <span className="ms-1.5 text-[11px] font-normal text-[var(--accent)]">
                                · {t('contacts.isPrimary')}
                              </span>
                            )}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 text-[var(--muted-foreground)]">
                          {ct.jobTitle || '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          <button
                            type="button"
                            onClick={() => onSelectCompany(ct.companyId)}
                            className="text-start text-[var(--foreground)] hover:text-[var(--accent)] cursor-pointer"
                          >
                            {companyLabel || ct.companyId}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 font-mono-tech tabular-nums whitespace-nowrap" dir="ltr">
                          {ct.phoneE164 || ct.phone || '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono-tech text-[var(--muted-foreground)]" dir="ltr">
                          {ct.email || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-[var(--muted-foreground)]">
                          {ct.preferredLanguage === 'en' ? t('common.english') : t('common.arabic')}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center justify-end gap-1.5">
                            {telUrl && (
                              <Tooltip label={t('contacts.callNow')} side="top">
                                <a
                                  href={telUrl}
                                  aria-label={t('contacts.callNow')}
                                  className="p-1.5 rounded-lg border border-[var(--border)] hover:border-[var(--accent)]"
                                >
                                  <Phone className="w-3.5 h-3.5 text-[var(--accent)]" />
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
                                  className="p-1.5 rounded-lg border border-[var(--border)] hover:border-[var(--accent)]"
                                >
                                  <MessageSquare className="w-3.5 h-3.5 text-[var(--accent)]" />
                                </a>
                              </Tooltip>
                            )}
                            {ct.email && (
                              <Tooltip label={ct.email} side="top">
                                <a
                                  href={`mailto:${encodeURIComponent(ct.email)}`}
                                  aria-label={ct.email}
                                  className="p-1.5 rounded-lg border border-[var(--border)] hover:border-[var(--accent)]"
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
              </table>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {pagedContacts.map((ct) => (
                <ContactGridCard
                  key={ct.id}
                  contact={ct}
                  companyLabel={companyNameMap.get(ct.companyId)}
                  locale={locale}
                  t={t}
                  onSelectCompany={onSelectCompany}
                />
              ))}
            </div>
          )}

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
    </div>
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
  locale,
  t,
  onSelectCompany,
}: {
  contact: Contact;
  companyLabel: string | undefined;
  locale: 'ar' | 'en';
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
        className="pointer-events-none absolute inset-0 rounded-xl shadow-[var(--shadow-popover)]"
      />
      <Card className="relative p-4 flex items-start justify-between gap-3 h-full">
        <div className="space-y-1 min-w-0">
          <button
            type="button"
            onClick={() => onSelectCompany(contact.companyId)}
            className="text-sm font-semibold text-[var(--foreground)] hover:text-[var(--accent)] text-start truncate block cursor-pointer"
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
        <div className="flex items-center gap-1.5 shrink-0">
          {telUrl && (
            <Tooltip label={t('contacts.callNow')}>
              <a
                href={telUrl}
                aria-label={t('contacts.callNow')}
                className="p-2 rounded-lg border border-[var(--border)] hover:border-[var(--accent)] inline-flex"
              >
                <Phone className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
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
                className="p-2 rounded-lg border border-[var(--border)] hover:border-[var(--accent)] inline-flex"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
              </a>
            </Tooltip>
          )}
        </div>
      </Card>
    </motion.div>
  );
}
