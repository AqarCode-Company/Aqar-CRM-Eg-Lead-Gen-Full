import { DataCard, FilterCard, RecordItem, RecordList, SummaryCard, SummaryGrid } from '@aqar/ui/workspace';
import { fetchCompanyCard } from '@aqar/api-client';
import { ClientName } from '@aqar/ui/shell';
import { Building2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { EmptyState, Input, Select } from '@aqar/ui/primitives';
import { useScope } from '@aqar/ui/shell/scope';
import { Table } from '@aqar/ui/controls';
import { DataPagination } from '@aqar/ui/data-workspace';
import { useI18n } from '@aqar/i18n';
import { socialErrorText } from '../social/socialErrors';
import { Alert } from '@aqar/ui/layout';
import { PageHeader } from '@aqar/ui/page-header';
import { formatDateOnly } from '@aqar/ui/formatting';
import { CoverageCard } from './CoverageCard';
import {
  fetchProspectOverview,
  fetchProspects,
  setProspectStage,
  type ProspectBucket,
  type ProspectFilters,
  type ProspectOverview,
  type ProspectRow,
  type ProspectsPage,
} from './prospectService';

/**
 * The prospects view, in the order he reads it: the funnel first, so the whole base is visible in one
 * look, then the list under the same filters, with the state change on the row itself.
 *
 * The four states are a grouping over the stage codes the data already holds; nothing here writes a
 * value the pipeline screens would not recognise.
 */

const EMPTY_FILTERS: ProspectFilters = {
  bucket: '',
  governorateId: '',
  sourceId: '',
  website: '',
  lastContact: '',
  search: '',
};

/**
 * The stage each of his four states writes. The picker works in states, not stages: a row in
 * negotiation is already "responded", so it must read that way, and picking the state it is already
 * in must not push it back to the first stage of that state.
 */
const STAGE_CHOICES: Array<{ bucket: ProspectBucket; code: string }> = [
  { bucket: 'likely', code: 'new' },
  { bucket: 'responded', code: 'contacted' },
  { bucket: 'implemented', code: 'won' },
  { bucket: 'excluded', code: 'lost' },
];

const BUCKET_TONE: Record<ProspectBucket, 'info' | 'warning' | 'success' | 'neutral'> = {
  likely: 'info',
  responded: 'warning',
  implemented: 'success',
  excluded: 'neutral',
};

interface ProspectsViewProps {
  timezone: string;
  onSelectCompany: (companyId: string) => void;
}

export function ProspectsView({ timezone, onSelectCompany }: ProspectsViewProps) {
  const { t, locale } = useI18n();
  const scope = useScope();
  const [filters, setFilters] = useState<ProspectFilters>(EMPTY_FILTERS);
  const [overview, setOverview] = useState<ProspectOverview | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [data, setData] = useState<ProspectsPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  // A move changes what counts as contacted, so the coverage above the list is read again.
  const [moves, setMoves] = useState(0);
  const latestRequest = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++latestRequest.current;
    setLoading(true);
    setError(null);
    try {
      const [summary, list] = await Promise.all([
        fetchProspectOverview({ ...filters, ...scope }),
        fetchProspects({ ...filters, ...scope }, page, pageSize),
      ]);
      if (latestRequest.current !== requestId) return;
      setOverview(summary);
      setData(list);
    } catch (err) {
      if (latestRequest.current === requestId) setError(socialErrorText(t, err));
    } finally {
      if (latestRequest.current === requestId) setLoading(false);
    }
  }, [filters, scope, page, pageSize, t]);

  // Another market or place is another list, so it starts from its first page.
  useEffect(() => setPage(1), [scope]);

  useEffect(() => {
    void load();
    return () => {
      latestRequest.current += 1;
    };
  }, [load]);

  const setFilter = <K extends keyof ProspectFilters>(key: K, value: ProspectFilters[K]) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };

  const contactDate = (value: string | null) => formatDateOnly(value ? new Date(value) : null, locale, timezone);

  const move = async (row: ProspectRow, bucket: string) => {
    const choice = STAGE_CHOICES.find((entry) => entry.bucket === bucket);
    if (!choice || choice.bucket === row.bucket) return;
    setMoving(row.id);
    setError(null);
    setNotice(null);
    try {
      await setProspectStage(row.id, choice.code);
      setMoves((count) => count + 1);
      setNotice(`${row.name} → ${t(`prospects.buckets.${choice.bucket}`)}`);
      await load();
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setMoving(null);
    }
  };

  const total = overview?.total ?? data?.total ?? 0;
  // No rows is a state of its own, not an empty table: the box around a table has no height of its
  // own, so an empty body left nothing on screen under the filters. The screen says it in words,
  // the way the audit log does, and the table only exists when there is something in it.
  const items = data?.items ?? [];
  const showEmpty = !loading && items.length === 0;

  return (
    <div className="crm-page-stack">
      <PageHeader title={t('prospects.title')} subtitle={t('prospects.subtitle')} />

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <SummaryGrid label={t('prospects.funnel')}>
        {(overview?.buckets ?? []).map((bucket) => {
          const share = total > 0 ? Math.round((bucket.count / total) * 100) : 0;
          const active = filters.bucket === bucket.key;
          return (
            <SummaryCard
              key={bucket.key}
              label={t(`prospects.buckets.${bucket.key}`)}
              hint={`${share}%`}
              value={bucket.count.toLocaleString('en-US')}
              share={share}
              tone={BUCKET_TONE[bucket.key]}
              onClick={() => setFilter('bucket', active ? '' : bucket.key)}
              pressed={active}
            />
          );
        })}
      </SummaryGrid>

      <CoverageCard revision={moves} />

      <FilterCard
        search={
          <Input
            value={filters.search}
            onChange={(event) => setFilter('search', event.target.value)}
            placeholder={t('prospects.searchPlaceholder')}
            aria-label={t('common.search')}
          />
        }
      >
        <Select
          value={filters.governorateId}
          onValueChange={(value) => setFilter('governorateId', value)}
          aria-label={t('prospects.governorate')}
        >
          <option value="">{t('prospects.allGovernorates')}</option>
          {(overview?.governorates ?? []).map((row) => (
            <option key={row.id} value={row.id}>
              {row.label} ({row.count})
            </option>
          ))}
        </Select>
        <Select
          value={filters.sourceId}
          onValueChange={(value) => setFilter('sourceId', value)}
          aria-label={t('prospects.source')}
        >
          <option value="">{t('prospects.allSources')}</option>
          {(overview?.sources ?? []).map((row) => (
            <option key={row.id} value={row.id}>
              {row.label} ({row.count})
            </option>
          ))}
        </Select>
        <Select
          value={filters.website}
          onValueChange={(value) => setFilter('website', value as ProspectFilters['website'])}
          aria-label={t('prospects.website')}
        >
          <option value="">{t('prospects.allWebsites')}</option>
          <option value="yes">{t('prospects.websiteYes')}</option>
          <option value="no">{t('prospects.websiteNone')}</option>
          <option value="stale">{t('prospects.websiteStale')}</option>
        </Select>
        <Select
          value={filters.lastContact}
          onValueChange={(value) => setFilter('lastContact', value as ProspectFilters['lastContact'])}
          aria-label={t('prospects.lastContact')}
        >
          <option value="">{t('prospects.allLastContact')}</option>
          <option value="never">{t('prospects.neverContacted')}</option>
          <option value="7">{t('prospects.last7Days')}</option>
          <option value="30">{t('prospects.last30Days')}</option>
          <option value="90">{t('prospects.last90Days')}</option>
        </Select>
      </FilterCard>

      <DataCard
        title={t('prospects.list')}
        count={loading ? null : total.toLocaleString('en-US')}
        loading={loading && !data}
        empty={
          showEmpty ? (
            <EmptyState icon={Building2} title={t('common.noData')} description={t('prospects.empty')} />
          ) : null
        }
      >
        <div className="hidden md:block">
          <Table className="crm-cell-pad" minInline="narrow">
            <thead>
              <tr className="text-xs text-[var(--muted-foreground)]">
                <th scope="col" className="text-start font-medium whitespace-nowrap">
                  {t('prospects.name')}
                </th>
                <th scope="col" className="text-start font-medium whitespace-nowrap">
                  {t('prospects.governorate')}
                </th>
                <th scope="col" className="text-start font-medium whitespace-nowrap">
                  {t('prospects.source')}
                </th>
                <th scope="col" className="text-start font-medium whitespace-nowrap">
                  {t('prospects.website')}
                </th>
                <th scope="col" className="text-start font-medium whitespace-nowrap">
                  {t('prospects.lastContact')}
                </th>
                <th scope="col" className="text-start font-medium whitespace-nowrap">
                  {t('prospects.status')}
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={row.id} className="border-t border-[var(--border)]">
                  <td>
                    <ClientName
                      companyId={row.id}
                      name={row.name}
                      load={fetchCompanyCard}
                      onOpen={onSelectCompany}
                      className="text-start text-[var(--foreground)] hover:text-[var(--accent-text)] cursor-pointer"
                    />
                  </td>
                  <td className="text-[var(--muted-foreground)]">{row.region ?? '—'}</td>
                  <td className="text-[var(--muted-foreground)] whitespace-nowrap">{row.source ?? '—'}</td>
                  <td className="text-[var(--muted-foreground)] whitespace-nowrap">
                    {row.hasWebsite ? t('prospects.websiteYes') : t('prospects.websiteNo')}
                  </td>
                  <td className="text-[var(--muted-foreground)] whitespace-nowrap">{contactDate(row.lastContactAt)}</td>
                  <td>
                    <Select
                      value={row.bucket ?? ''}
                      placeholder={row.stageCode}
                      onValueChange={(value) => void move(row, value)}
                      disabled={moving === row.id}
                      aria-label={`${t('prospects.rowStateAria')} ${row.name}`}
                    >
                      {STAGE_CHOICES.map((choice) => (
                        <option key={choice.bucket} value={choice.bucket}>
                          {t(`prospects.buckets.${choice.bucket}`)}
                        </option>
                      ))}
                    </Select>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>

        {/* One prospect per row below md: the table needs a sideways scroll at 390, and a record row
            does not. Same fields, same state picker, same handler. */}
        <div className="md:hidden">
          <RecordList label={t('prospects.list')}>
            {items.map((row) => (
              <RecordItem
                key={row.id}
                title={
                  <ClientName
                    companyId={row.id}
                    name={row.name}
                    load={fetchCompanyCard}
                    onOpen={onSelectCompany}
                    className="text-start cursor-pointer"
                  />
                }
                detail={[
                  row.region,
                  row.hasWebsite ? t('prospects.websiteYes') : t('prospects.websiteNo'),
                  `${t('prospects.lastContact')}: ${contactDate(row.lastContactAt)}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                actions={
                  <Select
                    value={row.bucket ?? ''}
                    placeholder={row.stageCode}
                    onValueChange={(value) => void move(row, value)}
                    disabled={moving === row.id}
                    aria-label={`${t('prospects.rowStateAria')} ${row.name}`}
                  >
                    {STAGE_CHOICES.map((choice) => (
                      <option key={choice.bucket} value={choice.bucket}>
                        {t(`prospects.buckets.${choice.bucket}`)}
                      </option>
                    ))}
                  </Select>
                }
              />
            ))}
          </RecordList>
        </div>
      </DataCard>

      {!showEmpty && (
        <DataPagination
          page={page}
          pageSize={pageSize}
          totalItems={data?.total ?? 0}
          onPageChange={setPage}
          onPageSizeChange={(size: number) => {
            setPageSize(size);
            setPage(1);
          }}
          locale={locale}
        />
      )}
    </div>
  );
}
