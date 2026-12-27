import { ListChecks } from 'lucide-react';
import { IconButton } from '@aqar/ui/controls';
import { Alert } from '@aqar/ui/layout';
import { DataPagination } from '@aqar/ui/data-workspace';
import {
  DataCard,
  FactsGrid,
  RecordItem,
  RecordList,
  SectionCard,
  SplitLayout,
  usePagedList,
} from '@aqar/ui/workspace';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { formatAppError } from '@aqar/shared-utils';
import { Loader2, Play, RefreshCw, Square } from 'lucide-react';
import { Button, EmptyState, FormField, LoadingState, Progress, Select, StatusText } from '@aqar/ui/primitives';
import { PageHeader } from '@aqar/ui/page-header';
import { useI18n } from '@aqar/i18n';
import { formatDateTime } from '@aqar/ui/formatting';
import { createExtractionJob, fetchJob, fetchJobs, runJobStep, stopJob, type Job, type JobItem } from './jobsService';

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

  const open = useCallback(
    async (id: string, select = true) => {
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
    },
    [t, locale],
  );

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

  const { rows, pagination } = usePagedList(selected?.items ?? [], 15, selected?.job.id);

  if (loading) {
    return (
      <div className="crm-page-stack">
        <PageHeader title={t('jobs.title')} subtitle={t('jobs.subtitle')} />
        <LoadingState rows={6} />
      </div>
    );
  }

  return (
    <div className="crm-page-stack">
      <PageHeader title={t('jobs.title')} subtitle={t('jobs.subtitle')} />

      <SectionCard title={t('jobs.create')} description={t('jobs.capHint')}>
        <div className="crm-row" data-align="end">
          <FormField label={t('jobs.perDomainCap')}>
            <Select value={cap} onChange={(event) => setCap(Number(event.target.value))}>
              {[1, 2, 3, 4, 5].map((value) => (
                <option key={value} value={value}>{`${value}`}</option>
              ))}
            </Select>
          </FormField>
          <Button onClick={() => void create()} disabled={busy}>
            {t('jobs.create')}
          </Button>
        </div>
      </SectionCard>
      {error && <Alert tone="error">{error}</Alert>}

      <SplitLayout
        main={
          selected ? (
            <>
              <SectionCard
                title={t(STATUS_KEY[selected.job.status])}
                description={t('jobs.nothingWritten')}
                actions={
                  <>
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
                      disabled={
                        selected.job.status === 'done' ||
                        selected.job.status === 'stopped' ||
                        (busy && activeJobId.current !== selected.job.id)
                      }
                    >
                      <Square className="h-3.5 w-3.5" />
                      <span>{t('jobs.stop')}</span>
                    </Button>
                  </>
                }
              >
                <Progress value={progress(selected.job)} label={`${selected.job.done}/${selected.job.total}`} />
                <FactsGrid
                  items={[
                    { label: t('jobs.doneWord'), value: selected.job.done },
                    { label: t('jobs.failedWord'), value: selected.job.failed },
                    { label: t('jobs.skippedWord'), value: selected.job.skipped },
                    { label: t('jobs.proposals'), value: selected.job.proposals },
                    { label: t('jobs.perDomainCap'), value: selected.job.per_domain_cap },
                  ]}
                />
                {selected.job.proposals > 0 && (
                  <Link href="/assistant" className="text-xs text-[var(--accent-text)] underline">
                    {locale === 'ar' ? 'راجع الاقتراحات في صفحة المساعد' : 'Review the proposals on the assistant page'}
                  </Link>
                )}
              </SectionCard>
              <DataCard
                title={t('jobs.sites')}
                count={selected.items.length}
                empty={selected.items.length === 0 ? <EmptyState icon={ListChecks} title={t('common.noData')} /> : null}
              >
                <RecordList label={t('jobs.sites')}>
                  {rows.map((item) => (
                    <RecordItem
                      key={item.id}
                      title={<bdi>{item.name_ar ?? item.company_id}</bdi>}
                      detail={<bdi>{`${item.domain ?? '—'}${item.error ? ` · ${item.error}` : ''}`}</bdi>}
                      status={<StatusText tone="neutral">{t(`jobs.item.${item.status}`)}</StatusText>}
                    />
                  ))}
                </RecordList>
              </DataCard>
              {selected.items.length > 0 && <DataPagination {...pagination} locale={locale} />}
            </>
          ) : (
            <EmptyState icon={ListChecks} headingLevel={2} title={t('jobs.pick')} />
          )
        }
        aside={
          <DataCard
            title={t('jobs.list')}
            count={jobs.length}
            actions={
              <IconButton label={t('jobs.refresh')} onClick={() => void load()}>
                <RefreshCw aria-hidden="true" />
              </IconButton>
            }
            empty={
              jobs.length === 0 ? <p className="text-xs text-[var(--muted-foreground)]">{t('jobs.none')}</p> : null
            }
          >
            <RecordList label={t('jobs.list')}>
              {jobs.map((job) => (
                <RecordItem
                  key={job.id}
                  selected={selected?.job.id === job.id}
                  title={
                    <button
                      type="button"
                      className="cursor-pointer text-start"
                      aria-current={selected?.job.id === job.id ? 'true' : undefined}
                      onClick={() => void open(job.id)}
                    >
                      {t(STATUS_KEY[job.status])}
                    </button>
                  }
                  detail={`${job.proposals} ${t('jobs.proposals')} · ${formatDateTime(new Date(job.created_at), locale)}`}
                  status={
                    <bdi className="text-xs tabular-nums text-[var(--muted-foreground)]">{`${job.done}/${job.total}`}</bdi>
                  }
                >
                  <Progress value={progress(job)} label={`${job.done}/${job.total}`} />
                </RecordItem>
              ))}
            </RecordList>
          </DataCard>
        }
      />
    </div>
  );
}
