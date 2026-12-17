import { useCallback, useEffect, useState } from 'react';
import { Button, Card, CardHeader, CardTitle, Input, Select, StatusText } from '../../components/ui/Primitives';
import { Table } from '../../components/ui/Controls';
import { DataPagination } from '../../components/ui/DataWorkspace';
import { useI18n } from '../../i18n/I18nContext';
import { socialErrorText } from '../social/socialErrors';
import { SocialNotice } from '../social/SocialNotice';
import {
  fetchProspectOverview,
  fetchProspects,
  setProspectStage,
  type ProspectBucket,
  type ProspectFilters,
  type ProspectOverview,
  type ProspectRow,
  type ProspectsPage,
} from '../../services/prospectService';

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
const STAGE_CHOICES: Array<{ bucket: ProspectBucket; label: string; code: string }> = [
  { bucket: 'likely', label: 'محتمل', code: 'new' },
  { bucket: 'responded', label: 'رد', code: 'contacted' },
  { bucket: 'implemented', label: 'تنفيذ', code: 'won' },
  { bucket: 'excluded', label: 'مستبعد', code: 'lost' },
];

const BUCKET_TONE: Record<ProspectBucket, string> = {
  likely: 'var(--info)',
  responded: 'var(--warning)',
  implemented: 'var(--success)',
  excluded: 'var(--muted-foreground)',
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

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [summary, list] = await Promise.all([
        fetchProspectOverview(filters),
        fetchProspects(filters, page, pageSize),
      ]);
      setOverview(summary);
      setData(list);
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setLoading(false);
    }
  }, [filters, page, pageSize, t]);

  useEffect(() => {
    void load();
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
      const label = STAGE_CHOICES.find((choice) => choice.code === stageCode)?.label ?? stageCode;
      setNotice(`${row.name} → ${label}`);
      await load();
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setMoving(null);
    }
  };

  const total = overview?.total ?? data?.total ?? 0;

  return (
    <div className="crm-page-stack">
      <header className="crm-page-header">
        <div className="space-y-[var(--space-1)]">
          <h1 className="text-xl font-semibold text-[var(--foreground)]">المحتملون</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            القاعدة كلها في الأربع حالات، ومن هنا تنقل أي سجل بينها.
          </p>
        </div>
      </header>

      {error && <SocialNotice tone="error">{error}</SocialNotice>}
      {notice && <SocialNotice tone="success">{notice}</SocialNotice>}

      <Card className="card-anatomy">
        <CardHeader>
          <CardTitle>المسار</CardTitle>
          <span className="text-xs text-[var(--muted-foreground)]">
            {loading ? t('common.loading') : `${total.toLocaleString('en-US')} سجل`}
          </span>
        </CardHeader>
        <div className="crm-grid-4">
          {(overview?.buckets ?? []).map((bucket) => {
            const share = total > 0 ? Math.round((bucket.count / total) * 100) : 0;
            const active = filters.bucket === bucket.key;
            return (
              <button
                key={bucket.key}
                type="button"
                onClick={() => setFilter('bucket', active ? '' : bucket.key)}
                className="card-anatomy rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-secondary)]/40 text-start transition-colors hover:border-[var(--accent)]/45"
                aria-pressed={active}
              >
                <div className="flex items-baseline gap-[var(--space-2)]">
                  <span className="text-2xl font-semibold text-[var(--foreground)]">
                    {bucket.count.toLocaleString('en-US')}
                  </span>
                  <span className="text-xs text-[var(--muted-foreground)]">{bucket.label}</span>
                  <span className="ms-auto text-xs text-[var(--muted-foreground)] opacity-70">{share}%</span>
                </div>
                <div className="mt-[var(--space-2)] h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${share}%`, backgroundColor: BUCKET_TONE[bucket.key] }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      <Card className="card-anatomy">
        <CardHeader>
          <CardTitle>القائمة</CardTitle>
        </CardHeader>
        <div className="crm-filter-grid">
          <Input
            className="crm-filter-search"
            value={filters.search}
            onChange={(event) => setFilter('search', event.target.value)}
            placeholder="ابحث باسم الفندق"
            aria-label="بحث"
          />
          <Select
            value={filters.governorateId}
            onValueChange={(value) => setFilter('governorateId', value)}
            aria-label="المحافظة"
          >
            <option value="">كل المحافظات</option>
            {(overview?.governorates ?? []).map((row) => (
              <option key={row.id} value={row.id}>
                {row.label} ({row.count})
              </option>
            ))}
          </Select>
          <Select value={filters.sourceId} onValueChange={(value) => setFilter('sourceId', value)} aria-label="المصدر">
            <option value="">كل المصادر</option>
            {(overview?.sources ?? []).map((row) => (
              <option key={row.id} value={row.id}>
                {row.label} ({row.count})
              </option>
            ))}
          </Select>
          <Select
            value={filters.website}
            onValueChange={(value) => setFilter('website', value as ProspectFilters['website'])}
            aria-label="الموقع"
          >
            <option value="">الموقع: الكل</option>
            <option value="yes">له موقع</option>
            <option value="no">مفيش موقع</option>
            <option value="stale">موقع قديم أو متعطل</option>
          </Select>
          <Select
            value={filters.lastContact}
            onValueChange={(value) => setFilter('lastContact', value as ProspectFilters['lastContact'])}
            aria-label="آخر تواصل"
          >
            <option value="">آخر تواصل: الكل</option>
            <option value="never">لم يُتواصل معه</option>
            <option value="7">آخر 7 أيام</option>
            <option value="30">آخر 30 يومًا</option>
            <option value="90">آخر 90 يومًا</option>
          </Select>
        </div>

        <div className="hidden md:block">
        <Table className="min-w-[720px]">
            <thead>
              <tr className="text-xs text-[var(--muted-foreground)]">
                <th scope="col" className="py-[var(--space-2)] text-start font-medium">الاسم</th>
                <th scope="col" className="py-[var(--space-2)] text-start font-medium">المحافظة</th>
                <th scope="col" className="py-[var(--space-2)] text-start font-medium">المصدر</th>
                <th scope="col" className="py-[var(--space-2)] text-start font-medium">الموقع</th>
                <th scope="col" className="py-[var(--space-2)] text-start font-medium">آخر تواصل</th>
                <th scope="col" className="py-[var(--space-2)] text-start font-medium">الحالة</th>
              </tr>
            </thead>
            <tbody>
              {(data?.items ?? []).map((row) => (
                <tr key={row.id} className="border-t border-[var(--border)]">
                  <td className="py-[var(--space-2)] pe-[var(--space-3)] text-[var(--foreground)]">{row.name}</td>
                  <td className="py-[var(--space-2)] pe-[var(--space-3)] text-[var(--muted-foreground)]">
                    {row.region ?? '—'}
                  </td>
                  <td className="py-[var(--space-2)] pe-[var(--space-3)] text-[var(--muted-foreground)]">
                    {row.source ?? '—'}
                  </td>
                  <td className="py-[var(--space-2)] pe-[var(--space-3)] text-[var(--muted-foreground)]">
                    {row.hasWebsite ? 'له موقع' : 'مفيش'}
                  </td>
                  <td className="py-[var(--space-2)] pe-[var(--space-3)] text-[var(--muted-foreground)]">
                    {formatDate(row.lastContactAt, locale)}
                  </td>
                  <td className="py-[var(--space-2)]">
                    <Select
                      value={row.stageCode}
                      onValueChange={(value) => void move(row, value)}
                      disabled={moving === row.id}
                      aria-label={`حالة ${row.name}`}
                    >
                      {STAGE_CHOICES.map((choice) => (
                        <option key={choice.code} value={choice.code}>
                          {choice.label}
                        </option>
                      ))}
                    </Select>
                  </td>
                </tr>
              ))}
              {!loading && (data?.items.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={6} className="py-[var(--space-4)] text-center text-[var(--muted-foreground)]">
                    مفيش سجلات تحت الفلاتر دي.
                  </td>
                </tr>
              )}
            </tbody>
        </Table>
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
                <span className="text-xs text-[var(--muted-foreground)]">المحافظة</span>
                <span className="text-xs text-[var(--foreground)]">{row.region ?? '—'}</span>
              </div>
              <div className="card-label">
                <span className="text-xs text-[var(--muted-foreground)]">الموقع</span>
                <span className="text-xs text-[var(--foreground)]">{row.hasWebsite ? 'له موقع' : 'مفيش'}</span>
              </div>
              <div className="card-label">
                <span className="text-xs text-[var(--muted-foreground)]">آخر تواصل</span>
                <span className="text-xs text-[var(--foreground)]">{formatDate(row.lastContactAt, locale)}</span>
              </div>
              <div className="card-label">
                <span className="text-xs text-[var(--muted-foreground)]">الحالة</span>
                <Select
                  value={row.stageCode}
                  onValueChange={(value) => void move(row, value)}
                  disabled={moving === row.id}
                  aria-label={`حالة ${row.name}`}
                >
                  {STAGE_CHOICES.map((choice) => (
                    <option key={choice.code} value={choice.code}>
                      {choice.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          ))}
          {!loading && (data?.items.length ?? 0) === 0 && (
            <p className="py-[var(--space-4)] text-center text-sm text-[var(--muted-foreground)]">
              مفيش سجلات تحت الفلاتر دي.
            </p>
          )}
        </div>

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
