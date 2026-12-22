import { Building2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Card, CardHeader, CardTitle, EmptyState, Input, Select, StatusText } from '@aqar/ui/primitives';
import { Table } from '@aqar/ui/controls';
import { DataPagination } from '@aqar/ui/data-workspace';
import { useI18n } from '@aqar/i18n';
import { socialErrorText } from '../social/socialErrors';
import { SocialNotice } from '../social/SocialNotice';
import { Stat } from '@aqar/ui/layout';
import { PageHeader } from '@aqar/ui/page-header';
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

/** The stages a row may be moved to, per bucket, so the picker offers his four states not eight. */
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

function formatDate(value: string | null, locale: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  // Arabic month names with Latin digits: the screen counts in Western digits everywhere, so a
  // date cannot be the one place that switches numeral system.
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function ProspectsView() {
  const { t, locale } = useI18n();
  const [filters, setFilters] = useState<ProspectFilters>(EMPTY_FILTERS);
  const [overview, setOverview] = useState<ProspectOverview | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [data, setData] = useState<ProspectsPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const latestRequest = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++latestRequest.current;
    setLoading(true);
    setError(null);
    try {
      const [summary, list] = await Promise.all([
        fetchProspectOverview(filters),
        fetchProspects(filters, page, pageSize),
      ]);
      if (latestRequest.current !== requestId) return;
      setOverview(summary);
      setData(list);
    } catch (err) {
      if (latestRequest.current === requestId) setError(socialErrorText(t, err));
    } finally {
      if (latestRequest.current === requestId) setLoading(false);
    }
  }, [filters, page, pageSize, t]);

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

  const move = async (row: ProspectRow, stageCode: string) => {
    if (stageCode === row.stageCode) return;
    setMoving(row.id);
    setError(null);
    setNotice(null);
    try {
      await setProspectStage(row.id, stageCode);
      const bucket = STAGE_CHOICES.find((choice) => choice.code === stageCode)?.bucket;
      const label = bucket ? t(`prospects.buckets.${bucket}`) : stageCode;
      setNotice(`${row.name} → ${label}`);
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

      {error && <SocialNotice tone="error">{error}</SocialNotice>}
      {notice && <SocialNotice tone="success">{notice}</SocialNotice>}

      <Card className="crm-panel">
        <CardHeader>
          <CardTitle>{t('prospects.funnel')}</CardTitle>
          <span className="text-xs text-[var(--muted-foreground)]">
            {loading
              ? t('common.loading')
              : `${total.toLocaleString('en-US')} ${t('prospects.recordsSuffix')}`}
          </span>
        </CardHeader>
        <div className="crm-grid-4">
          {(overview?.buckets ?? []).map((bucket) => {
            const share = total > 0 ? Math.round((bucket.count / total) * 100) : 0;
            const active = filters.bucket === bucket.key;
            return (
              <Stat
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
        </div>
      </Card>

      <Card className="crm-panel">
        <CardHeader>
          <CardTitle>{t('prospects.list')}</CardTitle>
        </CardHeader>
        <div className="crm-grid-5">
          <Input
            className="crm-filter-search"
            value={filters.search}
            onChange={(event) => setFilter('search', event.target.value)}
            placeholder={t('prospects.searchPlaceholder')}
            aria-label={t('common.search')}
          />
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
          <Select value={filters.sourceId} onValueChange={(value) => setFilter('sourceId', value)} aria-label={t('prospects.source')}>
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
        </div>

        {showEmpty ? (
          <EmptyState
            icon={Building2}
            title={t('common.noData')}
            description={t('prospects.empty')}
          />
        ) : (
          <>
        <div className="hidden md:block">
        <div className="crm-table-workspace">
          <Table className="crm-cell-pad" minInline="narrow" scroll="default">
              <thead>
                <tr className="text-xs text-[var(--muted-foreground)]">
                  <th scope="col" className="text-start font-medium whitespace-nowrap">{t('prospects.name')}</th>
                  <th scope="col" className="text-start font-medium whitespace-nowrap">{t('prospects.governorate')}</th>
                  <th scope="col" className="text-start font-medium whitespace-nowrap">{t('prospects.source')}</th>
                  <th scope="col" className="text-start font-medium whitespace-nowrap">{t('prospects.website')}</th>
                  <th scope="col" className="text-start font-medium whitespace-nowrap">{t('prospects.lastContact')}</th>
                  <th scope="col" className="text-start font-medium whitespace-nowrap">{t('prospects.status')}</th>
                </tr>
              </thead>
              <tbody>
                {(data?.items ?? []).map((row) => (
                  <tr key={row.id} className="border-t border-[var(--border)]">
                    <td className="text-[var(--foreground)]">{row.name}</td>
                    <td className="text-[var(--muted-foreground)]">
                      {row.region ?? '—'}
                    </td>
                    <td className="text-[var(--muted-foreground)] whitespace-nowrap">
                      {row.source ?? '—'}
                    </td>
                    <td className="text-[var(--muted-foreground)] whitespace-nowrap">
                      {row.hasWebsite ? t('prospects.websiteYes') : t('prospects.websiteNo')}
                    </td>
                    <td className="text-[var(--muted-foreground)] whitespace-nowrap">
                      {formatDate(row.lastContactAt, locale)}
                    </td>
                    <td>
                      <Select
                        value={row.stageCode}
                        onValueChange={(value) => void move(row, value)}
                        disabled={moving === row.id}
                        aria-label={`${t('prospects.rowStateAria')} ${row.name}`}
                      >
                        {STAGE_CHOICES.map((choice) => (
                          <option key={choice.code} value={choice.code}>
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
        </div>

        {/* One prospect per card below md: the table needs a sideways scroll at 390, and a card does
            not. Same fields, same state picker, same handler. */}
        <div className="grid gap-[var(--space-3)] md:hidden">
          {(data?.items ?? []).map((row) => (
            <div
              key={row.id}
              className="card-anatomy rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-secondary)]/40"
            >
              <div className="text-sm font-medium text-[var(--foreground)]">{row.name}</div>
              <div className="card-label">
                <span className="text-xs text-[var(--muted-foreground)]">{t('prospects.governorate')}</span>
                <span className="text-xs text-[var(--foreground)]">{row.region ?? '—'}</span>
              </div>
              <div className="card-label">
                <span className="text-xs text-[var(--muted-foreground)]">{t('prospects.website')}</span>
                <span className="text-xs text-[var(--foreground)]">{row.hasWebsite ? t('prospects.websiteYes') : t('prospects.websiteNo')}</span>
              </div>
              <div className="card-label">
                <span className="text-xs text-[var(--muted-foreground)]">{t('prospects.lastContact')}</span>
                <span className="text-xs text-[var(--foreground)]">{formatDate(row.lastContactAt, locale)}</span>
              </div>
              <div className="card-label">
                <span className="text-xs text-[var(--muted-foreground)]">{t('prospects.status')}</span>
                <Select
                  value={row.stageCode}
                  onValueChange={(value) => void move(row, value)}
                  disabled={moving === row.id}
                  aria-label={`${t('prospects.rowStateAria')} ${row.name}`}
                >
                  {STAGE_CHOICES.map((choice) => (
                    <option key={choice.code} value={choice.code}>
                      {t(`prospects.buckets.${choice.bucket}`)}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          ))}
        </div>
          </>
        )}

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
      </Card>
    </div>
  );
}
