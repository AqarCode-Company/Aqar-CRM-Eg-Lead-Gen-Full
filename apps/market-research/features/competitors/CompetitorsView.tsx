'use client';
import { useEffect, useMemo, useState } from 'react';
import { Archive, Building2, SquareArrowOutUpRight } from 'lucide-react';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { formatAppError, createRequestSequenceGuard } from '@aqar/shared-utils';
import { formatNumber } from '@aqar/ui/formatting';
import {
  archiveCompetitor,
  createCompetitor,
  listCompetitorsPage,
} from './competitorService';
import type { Competitor, CompetitorStatus, CompetitorType } from './types';
import { useToast } from '@aqar/ui/toast';
import { Table } from '@aqar/ui/controls';
import { SortableTableHead } from '@aqar/ui/data-workspace';
import {
  Button,
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  LoadingState,
  SearchInput,
  Select,
  StatusText,
  Textarea,
} from '@aqar/ui/primitives';
import { PageHeader } from '@aqar/ui/page-header';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';

/**
 * The competitor directory: the first screen of the module and the one every other screen links
 * back to. It reads only real rows, and an empty database shows an empty state rather than a
 * placeholder record.
 */
export function CompetitorsView({
  onOpenCompetitor,
  refreshTick,
}: {
  onOpenCompetitor: (competitorId: string) => void;
  refreshTick: number;
}) {
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();
  const [rows, setRows] = useState<Competitor[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // The retry control bumps this rather than nudging a filter: a failed read is not a
  // filter change, and assigning a value to itself is a render React throws away.
  const [reload, setReload] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<CompetitorStatus | 'all'>('all');
  const [competitorType, setCompetitorType] = useState<CompetitorType | 'all'>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [sortKey, setSortKey] = useState<'name' | 'city' | 'status' | 'lastVerified'>('lastVerified');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [archiving, setArchiving] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<Competitor | null>(null);
  const ownerUid = user?.uid ?? null;
  const guard = useMemo(() => createRequestSequenceGuard(), []);

  useEffect(() => {
    // Keyed to the id, not to the `user` object: an object dependency re-runs this read whenever
    // the provider hands back a new value for any reason, and a read that re-runs on every render
    // is a request storm the screen never asked for.
    if (!ownerUid) return;
    const requestId = guard.begin();
    setLoading(true);
    setError(null);
    void listCompetitorsPage(ownerUid, { search, status, competitorType, page, pageSize })
      .then((result) => {
        if (!guard.isCurrent(requestId)) return;
        // A filter can leave the current page past the end: fall back to a page that exists
        // rather than showing an empty table with a next button.
        if (result.items.length === 0 && result.totalCount > 0 && page > 1) {
          setPage(1);
          return;
        }
        setRows(result.items);
        setTotalCount(result.totalCount);
      })
      .catch((err) => {
        if (!guard.isCurrent(requestId)) return;
        setError(formatAppError(err, locale));
      })
      .finally(() => {
        if (guard.isCurrent(requestId)) setLoading(false);
      });
  }, [ownerUid, search, status, competitorType, page, pageSize, refreshTick, reload, locale, guard]);

  const statusLabel = (value: CompetitorStatus): string =>
    value === 'active'
      ? t('competitors.statusActive')
      : value === 'watch'
        ? t('competitors.statusWatch')
        : t('competitors.statusArchived');

  const typeLabel = (value: CompetitorType): string => {
    switch (value) {
      case 'agency':
        return t('competitors.typeAgency');
      case 'saas_local':
        return t('competitors.typeSaasLocal');
      case 'saas_foreign':
        return t('competitors.typeSaasForeign');
      case 'freelancer':
        return t('competitors.typeFreelancer');
      case 'reseller':
        return t('competitors.typeReseller');
      default:
        return t('competitors.typeOther');
    }
  };

  const toggleSort = (key: typeof sortKey) => {
    if (key === sortKey) {
      setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setSortKey(key);
    setSortDir(key === 'lastVerified' ? 'desc' : 'asc');
  };

  const sorted = [...rows].sort((a, b) => {
    const value = (competitor: Competitor): string | number => {
      switch (sortKey) {
        case 'name':
          return competitor.displayName;
        case 'city':
          return competitor.city ?? '';
        case 'status':
          return competitor.status;
        default:
          return competitor.lastVerifiedAt ? competitor.lastVerifiedAt.getTime() : 0;
      }
    };
    const left = value(a);
    const right = value(b);
    if (left === right) return 0;
    const compare = left < right ? -1 : 1;
    return sortDir === 'asc' ? compare : -compare;
  });

  return (
    <div className="crm-page-stack">
      <PageHeader
        title={t('competitors.title')}
        subtitle={t('competitors.subtitle')}
        actions={
          <PageHeaderActions
            primary={
              <Button onClick={() => setCreateOpen(true)}>{t('competitors.addCompetitor')}</Button>
            }
          />
        }
      />

      <Card className="crm-panel">
        <div className="crm-filter-grid">
          <SearchInput
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            placeholder={t('competitors.searchPlaceholder')}
            className="crm-filter-search"
          />
          <Select
            aria-label={t('competitors.filterStatus')}
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as CompetitorStatus | 'all');
              setPage(1);
            }}
            className="h-9"
          >
            <option value="all">{t('competitors.filterStatusAll')}</option>
            <option value="active">{t('competitors.statusActive')}</option>
            <option value="watch">{t('competitors.statusWatch')}</option>
            <option value="archived">{t('competitors.statusArchived')}</option>
          </Select>
          <Select
            aria-label={t('competitors.filterType')}
            value={competitorType}
            onChange={(event) => {
              setCompetitorType(event.target.value as CompetitorType | 'all');
              setPage(1);
            }}
            className="h-9"
          >
            <option value="all">{t('competitors.filterTypeAll')}</option>
            <option value="agency">{t('competitors.typeAgency')}</option>
            <option value="saas_local">{t('competitors.typeSaasLocal')}</option>
            <option value="saas_foreign">{t('competitors.typeSaasForeign')}</option>
            <option value="freelancer">{t('competitors.typeFreelancer')}</option>
            <option value="reseller">{t('competitors.typeReseller')}</option>
            <option value="other">{t('competitors.typeOther')}</option>
          </Select>
        </div>
      </Card>

      {loading ? (
        <LoadingState rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => setReload((count) => count + 1)} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Building2}
          headingLevel={2}
          title={
            search || status !== 'all' || competitorType !== 'all'
              ? t('competitors.noMatchTitle')
              : t('competitors.emptyTitle')
          }
          description={
            search || status !== 'all' || competitorType !== 'all'
              ? t('competitors.noMatchBody')
              : t('competitors.emptyDescription')
          }
          action={
            search || status !== 'all' || competitorType !== 'all' ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch('');
                  setStatus('all');
                  setCompetitorType('all');
                  setPage(1);
                }}
              >
                {t('common.resetFilters')}
              </Button>
            ) : (
              <Button onClick={() => setCreateOpen(true)}>{t('competitors.addCompetitor')}</Button>
            )
          }
        />
      ) : (
        <Card className="crm-table-workspace p-0">
          <Table
            className="text-start text-xs"
            scroll="default" containerClassName="rounded-none border-0 shadow-none"
          >
              <thead>
                <tr className="text-[var(--muted-foreground)]">
                  <SortableTableHead
                    label={t('competitors.columnName')}
                    active={sortKey === 'name'}
                    dir={sortDir}
                    onSort={() => toggleSort('name')}
                  />
                  <th scope="col" className="px-3 py-2.5 text-start font-medium">
                    {t('competitors.columnType')}
                  </th>
                  <SortableTableHead
                    label={t('competitors.columnCity')}
                    active={sortKey === 'city'}
                    dir={sortDir}
                    onSort={() => toggleSort('city')}
                    className="hidden sm:table-cell"
                  />
                  <SortableTableHead
                    label={t('competitors.columnStatus')}
                    active={sortKey === 'status'}
                    dir={sortDir}
                    onSort={() => toggleSort('status')}
                  />
                  <SortableTableHead
                    label={t('competitors.columnLastVerified')}
                    active={sortKey === 'lastVerified'}
                    dir={sortDir}
                    onSort={() => toggleSort('lastVerified')}
                    className="hidden sm:table-cell"
                  />
                  <th scope="col" className="hidden px-3 py-2.5 text-end font-medium sm:table-cell">
                    {t('competitors.columnActions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {sorted.map((competitor) => (
                  <tr key={competitor.id} className="hover:bg-[var(--surface-muted)]/70">
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => onOpenCompetitor(competitor.id)}
                        className="text-start font-semibold text-[var(--foreground)] hover:text-[var(--accent-text)]"
                      >
                        {competitor.displayName}
                      </button>
                      {competitor.nameEn && competitor.nameEn !== competitor.displayName && (
                        <div className="text-2xs text-[var(--muted-foreground)]">
                          {competitor.nameEn}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-[var(--muted-foreground)]">
                      {typeLabel(competitor.competitorType)}
                    </td>
                    <td className="hidden px-3 py-2.5 text-[var(--muted-foreground)] sm:table-cell">
                      {competitor.city ?? '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusText
                        tone={
                          competitor.status === 'active'
                            ? 'success'
                            : competitor.status === 'watch'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {statusLabel(competitor.status)}
                      </StatusText>
                    </td>
                    <td className="hidden whitespace-nowrap px-3 py-2.5 font-mono-tech text-[var(--muted-foreground)] sm:table-cell">
                      {competitor.lastVerifiedAt
                        ? new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB-u-nu-latn').format(
                            competitor.lastVerifiedAt,
                          )
                        : t('competitors.neverVerified')}
                    </td>
                    <td className="hidden px-3 py-2.5 text-end sm:table-cell">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t('competitors.openRecord')}
                          title={t('competitors.openRecord')}
                          onClick={() => onOpenCompetitor(competitor.id)}
                        >
                          <SquareArrowOutUpRight className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t('competitors.archive')}
                          title={t('competitors.archive')}
                          onClick={() => setArchiveTarget(competitor)}
                        >
                          <Archive className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          <div className="crm-row justify-between border-t border-[var(--border)] px-4 py-2 text-xs text-[var(--muted-foreground)]">
            <span>
              {t('competitors.countLabel')}: {formatNumber(rows.length)} / {formatNumber(totalCount)}
            </span>
            <div className="crm-row" data-wrap="false">
              <Select
                aria-label={t('competitors.pageSize')}
                value={String(pageSize)}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(1);
                }}
                className="h-8 w-20"
              >
                <option value="5">5</option>
                <option value="10">10</option>
                <option value="25">25</option>
                <option value="50">50</option>
              </Select>
              <Button
                variant="ghost"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                {t('common.previous')}
              </Button>
              <span className="whitespace-nowrap font-mono-tech">
                {formatNumber(page)} / {formatNumber(Math.max(1, Math.ceil(totalCount / pageSize)))}
              </span>
              <Button
                variant="ghost"
                size="sm"
                disabled={page * pageSize >= totalCount}
                onClick={() => setPage((current) => current + 1)}
              >
                {t('common.next')}
              </Button>
            </div>
          </div>
        </Card>
      )}

      <CreateCompetitorDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSubmit={async (input) => {
          if (!user) return;
          // A refused save leaves the dialog open with everything that was typed in it.
          try {
            const id = await createCompetitor(user.uid, input, user.email ?? user.uid);
            setCreateOpen(false);
            showToast(t('competitors.createdToast'), 'success');
            onOpenCompetitor(id);
          } catch (err) {
            showToast(formatAppError(err, locale), 'error');
          }
        }}
      />

      <Dialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title={t('competitors.archiveTitle')}
        subtitle={archiveTarget?.displayName}
        closeLabel={t('common.close')}
        footer={
          <div className="crm-row" data-justify="end">
            <Button variant="ghost" onClick={() => setArchiveTarget(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              loading={archiving}
              onClick={async () => {
                if (!user || !archiveTarget) return;
                setArchiving(true);
                try {
                  await archiveCompetitor(user.uid, archiveTarget.id, user.email ?? user.uid);
                  setArchiveTarget(null);
                  showToast(t('competitors.archivedToast'), 'success');
                  setReload((count) => count + 1);
                } catch (err) {
                  showToast(formatAppError(err, locale), 'error');
                } finally {
                  setArchiving(false);
                }
              }}
            >
              {t('competitors.archive')}
            </Button>
          </div>
        }
      >
        <p className="text-sm text-[var(--muted-foreground)]">{t('competitors.archiveBody')}</p>
      </Dialog>
    </div>
  );
}

function CreateCompetitorDialog({
  open,
  onClose,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (input: {
    nameAr: string | null;
    nameEn: string | null;
    competitorType: CompetitorType;
    city: string | null;
    website: string | null;
    notes: string | null;
  }) => Promise<void>;
}) {
  const { t } = useI18n();
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [competitorType, setCompetitorType] = useState<CompetitorType>('agency');
  const [city, setCity] = useState('');
  const [website, setWebsite] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('competitors.addCompetitor')}
      closeLabel={t('common.close')}
      footer={
        <div className="crm-row" data-justify="end">
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            loading={saving}
            disabled={!nameAr.trim() && !nameEn.trim()}
            onClick={async () => {
              setSaving(true);
              try {
                await onSubmit({
                  nameAr: nameAr.trim() || null,
                  nameEn: nameEn.trim() || null,
                  competitorType,
                  city: city.trim() || null,
                  website: website.trim() || null,
                  notes: notes.trim() || null,
                });
              } finally {
                setSaving(false);
              }
            }}
          >
            {t('common.save')}
          </Button>
        </div>
      }
    >
      <div className="crm-stack" data-space="loose">
        <FormField label={t('competitors.fieldNameAr')} required>
          <Input value={nameAr} onChange={(event) => setNameAr(event.target.value)} />
        </FormField>
        <FormField label={t('competitors.fieldNameEn')}>
          <Input dir="ltr" value={nameEn} onChange={(event) => setNameEn(event.target.value)} />
        </FormField>
        <FormField label={t('competitors.fieldType')}>
          <Select
            value={competitorType}
            onChange={(event) => setCompetitorType(event.target.value as CompetitorType)}
          >
            <option value="agency">{t('competitors.typeAgency')}</option>
            <option value="saas_local">{t('competitors.typeSaasLocal')}</option>
            <option value="saas_foreign">{t('competitors.typeSaasForeign')}</option>
            <option value="freelancer">{t('competitors.typeFreelancer')}</option>
            <option value="reseller">{t('competitors.typeReseller')}</option>
            <option value="other">{t('competitors.typeOther')}</option>
          </Select>
        </FormField>
        <FormField label={t('competitors.fieldCity')}>
          <Input value={city} onChange={(event) => setCity(event.target.value)} />
        </FormField>
        <FormField label={t('competitors.fieldWebsite')}>
          <Input dir="ltr" value={website} onChange={(event) => setWebsite(event.target.value)} />
        </FormField>
        <FormField label={t('competitors.fieldNotes')}>
          <Textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </FormField>
      </div>
    </Dialog>
  );
}
