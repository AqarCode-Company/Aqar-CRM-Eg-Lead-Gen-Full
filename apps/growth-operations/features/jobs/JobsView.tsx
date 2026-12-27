import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { formatAppError } from '@aqar/shared-utils';
import { Loader2, Play, RefreshCw, Square } from 'lucide-react';
import { Button, Card, Select } from '@aqar/ui/primitives';
import { PageHeader } from '@aqar/ui/page-header';
import { useI18n } from '@aqar/i18n';
import { formatDateTime } from '@aqar/ui/formatting';
import {
  createExtractionJob,
  fetchJob,
  fetchJobs,
  runJobStep,
  stopJob,
  type Job,
  type JobItem,
} from './jobsService';

const STATUS_KEY: Record<Job['status'], string> = {
  queued: 'jobs.statusQueued',
  running: 'jobs.statusRunning',
  stopped: 'jobs.statusStopped',
  done: 'jobs.statusDone',
  failed: 'jobs.statusFailed',
};

/**
 * The jobs screen.
 *
 * A run over every company with a website is queued, then worked in small batches: the screen asks
 * for the next batch, shows the progress, and stops at the next site boundary when he presses stop.
 * The per-domain cap is set before the run starts, so a chain that lists twenty properties on one
 * domain is read once rather than twenty times.
 */
export function JobsView() {
  const { t, locale } = useI18n();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selected, setSelected] = useState<{ job: Job; items: JobItem[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cap, setCap] = useState(1);
  const running = useRef(false);
  const activeJobId = useRef<string | null>(null);
  const selectedJobId = useRef<string | null>(null);
  const selectionRequest = useRef(0);

  const load = useCallback(async () => {
    try {
      const next = await fetchJobs();
      setJobs(next);
      return next;
    } catch (err) {
      setError(formatAppError(err, locale, t('jobs.loadFailed')));
      return [];
    }
  }, [t, locale]);

  const open = useCallback(async (id: string, select = true) => {
    if (select) selectedJobId.current = id;
    const request = ++selectionRequest.current;
    try {
      const detail = await fetchJob(id);
      if (selectionRequest.current === request && selectedJobId.current === id) {
        setSelected(detail);
      }
    } catch (err) {
      if (selectionRequest.current === request && selectedJobId.current === id) {
        setError(formatAppError(err, locale, t('jobs.loadFailed')));
      }
    }
  }, [t, locale]);

  useEffect(() => {
    void (async () => {
      const next = await load();
      const targetId = selectedJobId.current ?? next[0]?.id;
      if (targetId) await open(targetId, !selectedJobId.current);
      setLoading(false);
    })();
  }, [load, open]);

  useEffect(() => {
    return () => {
      // Let the in-flight server batch finish, but prevent another batch after unmount.
      running.current = false;
      selectionRequest.current += 1;
    };
  }, []);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const job = await createExtractionJob(cap);
      await load();
      await open(job.id);
    } catch (err) {
      setError(formatAppError(err, locale, t('jobs.createFailed')));
    } finally {
      setBusy(false);
    }
  };

  const stop = async (id: string) => {
    if (running.current && activeJobId.current !== id) return;
    running.current = false;
    try {
      await stopJob(id);
      await load();
      if (selectedJobId.current === id) await open(id, false);
    } catch (err) {
      setError(formatAppError(err, locale, t('jobs.stopFailed')));
    }
  };

  const work = async (id: string) => {
    if (running.current) return;
    running.current = true;
    activeJobId.current = id;
    setBusy(true);
    setError(null);
    try {
      for (let step = 0; step < 200 && running.current; step += 1) {
        if (!running.current) break;
        const result = await runJobStep(id, 2);
        await load();
        if (selectedJobId.current === id) await open(id, false);
        if (!running.current) break;
        if (result.job.status === 'done' || result.job.status === 'stopped') break;
      }
    } catch (err) {
      setError(formatAppError(err, locale, t('jobs.runFailed')));
    } finally {
      running.current = false;
      activeJobId.current = null;
      setBusy(false);
    }
  };

  const progress = (job: Job) => {
    const finished = job.done;
    return job.total > 0 ? Math.min(100, Math.round((finished / job.total) * 100)) : 0;
  };

  if (loading) return <Card className="p-[var(--space-6)] text-sm text-[var(--muted-foreground)]">{t('common.loading')}</Card>;

  return (
    <div className="crm-page-stack">
      <PageHeader title={t('jobs.title')} subtitle={t('jobs.subtitle')} />

      <Card className="crm-panel">
        <div className="flex flex-wrap items-end gap-[var(--space-2)]">
          <label className="text-2xs text-[var(--muted-foreground)]">
            {t('jobs.perDomainCap')}
            <Select className="mt-[var(--space-1)] w-40" value={cap} onChange={(event) => setCap(Number(event.target.value))}>
              {[1, 2, 3, 4, 5].map((value) => (
                <option key={value} value={value}>{`${value}`}</option>
              ))}
            </Select>
          </label>
          <Button size="sm" onClick={() => void create()} disabled={busy}>
            {t('jobs.create')}
          </Button>
          <span className="text-2xs text-[var(--muted-foreground)]">{t('jobs.capHint')}</span>
        </div>
        {error && <p className="text-xs text-[var(--error-text)]">{error}</p>}
      </Card>

      <div className="crm-grid-3">
        <Card className="crm-panel lg:col-span-1">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">{t('jobs.list')}</h2>
            <button
              type="button"
              aria-label={t('jobs.refresh')}
              className="rounded-[var(--radius-xs)] p-[var(--space-1)] text-[var(--muted-foreground)] hover:text-[var(--accent-text)]"
              onClick={() => void load()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
          {jobs.length === 0 && <p className="text-xs text-[var(--muted-foreground)]">{t('jobs.none')}</p>}
          {jobs.map((job) => (
            <button
              key={job.id}
              type="button"
              onClick={() => void open(job.id)}
              className={`w-full rounded-[var(--radius)] border p-[var(--space-2)] text-start text-xs ${
                selected?.job.id === job.id ? 'border-[var(--accent)]' : 'border-[var(--border)]'
              }`}
            >
              <div className="crm-row" data-wrap="false" data-justify="between">
                <span className="font-medium">{t(STATUS_KEY[job.status])}</span>
                <span className="tabular-nums text-[var(--muted-foreground)]">{`${job.done}/${job.total}`}</span>
              </div>
              <div className="mt-[var(--space-1)] h-1.5 w-full rounded-[var(--radius-xs)] bg-[var(--muted)]">
                <div className="crm-progress-fill h-1.5 rounded-[var(--radius-xs)] bg-[var(--accent)]" style={{ '--meter-value': `${progress(job)}%` } as React.CSSProperties} />
              </div>
              <div className="mt-[var(--space-1)] text-2xs text-[var(--muted-foreground)]">
                {`${job.proposals} ${t('jobs.proposals')} · ${formatDateTime(new Date(job.created_at), locale)}`}
              </div>
            </button>
          ))}
        </Card>

        <Card className="crm-panel lg:col-span-2">
          {!selected ? (
            <p className="text-xs text-[var(--muted-foreground)]">{t('jobs.pick')}</p>
          ) : (
            <>
              <div className="crm-row" data-justify="between">
                <div>
                  <h2 className="text-sm font-semibold">{t(STATUS_KEY[selected.job.status])}</h2>
                  <p className="mt-[calc(var(--space-1)/2)] text-2xs text-[var(--muted-foreground)]">
                    {`${selected.job.done} ${t('jobs.doneWord')} · ${selected.job.failed} ${t('jobs.failedWord')} · ${selected.job.skipped} ${t('jobs.skippedWord')} · ${selected.job.proposals} ${t('jobs.proposals')} · ${t('jobs.perDomainCap')}: ${selected.job.per_domain_cap}`}
                  </p>
                  {selected.job.proposals > 0 && (
                    <Link href="/assistant" className="text-2xs text-[var(--accent-text)] underline">
                      {locale === 'ar' ? 'راجع الاقتراحات في صفحة المساعد' : 'Review the proposals on the assistant page'}
                    </Link>
                  )}
                </div>
                <div className="crm-row" data-wrap="false">
                  <Button
                    size="sm"
                    onClick={() => void work(selected.job.id)}
                    disabled={busy || selected.job.status === 'done' || selected.job.status === 'stopped'}
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                    <span>{t('jobs.run')}</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void stop(selected.job.id)}
                    disabled={selected.job.status === 'done' || selected.job.status === 'stopped' || (busy && activeJobId.current !== selected.job.id)}
                  >
                    <Square className="h-3.5 w-3.5" />
                    <span>{t('jobs.stop')}</span>
                  </Button>
                </div>
              </div>
              <div className="h-2 w-full rounded-[var(--radius-xs)] bg-[var(--muted)]">
                <div className="crm-progress-fill h-2 rounded-[var(--radius-xs)] bg-[var(--accent)]" style={{ '--meter-value': `${progress(selected.job)}%` } as React.CSSProperties} />
              </div>
              <p className="text-2xs text-[var(--muted-foreground)]">{t('jobs.nothingWritten')}</p>
              <div className="max-h-96 overflow-auto divide-y divide-[var(--border)]">
                {selected.items.map((item) => (
                  <div key={item.id} className="flex items-start justify-between gap-[var(--space-2)] py-[var(--space-2)] text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-medium">{item.name_ar ?? item.company_id}</div>
                      <div className="text-2xs text-[var(--muted-foreground)]" dir="ltr">
                        {`${item.domain ?? '—'}${item.error ? ` · ${item.error}` : ''}`}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-[var(--muted)] px-[var(--space-2)] py-[calc(var(--space-1)/2)] text-2xs">
                      {t(`jobs.item.${item.status}`)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
