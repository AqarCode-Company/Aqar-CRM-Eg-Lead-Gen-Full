import { useEffect, useMemo, useState } from 'react';
import {
  DataCard,
  RecordItem,
  RecordList,
  SectionCard,
  SummaryCard,
  SummaryGrid,
  useConfirm,
} from '@aqar/ui/workspace';
import { CalendarRange, Copy, Link2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { fetchCompanyCard } from '@aqar/api-client';
import { ClientName } from '@aqar/ui/shell';
import { useAuth } from '@aqar/auth';
import { useI18n } from '@aqar/i18n';
import { useToast } from '@aqar/ui/toast';
import { Table, TD, TH } from '@aqar/ui/controls';
import { Form } from '@aqar/ui/form';
import { formatAppError } from '@aqar/shared-utils';
import { formatDateTime } from '@aqar/ui/formatting';
import { createAbortableRequestController, createRequestSequenceGuard } from '@aqar/shared-utils';
import {
  addChannelFeed,
  fetchChannelFeeds,
  removeChannelFeed,
  rotateChannelFeedToken,
  syncChannelFeed,
  type ChannelCode,
  type ChannelFeed,
  type ChannelOverview,
} from './channelService';
import { feedAddress, upcomingDays } from './channelCalendar';
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  LoadingState,
  Select,
  StatusText,
} from '@aqar/ui/primitives';
import { PageHeader } from '@aqar/ui/page-header';
import { PageHeaderActions } from '@aqar/ui/page-header-actions';

const CHANNEL_LABEL: Record<ChannelCode, string> = {
  booking: 'channels.channelBooking',
  airbnb: 'channels.channelAirbnb',
  expedia: 'channels.channelExpedia',
  other: 'channels.channelOther',
};

function publishedAddress(path: string | null): string | null {
  return feedAddress(
    path,
    process.env.NEXT_PUBLIC_API_BASE_URL,
    typeof window === 'undefined' ? '' : window.location.origin,
  );
}

function dayLabel(day: string, locale: 'ar' | 'en'): { weekday: string; day: string } {
  const date = new Date(`${day}T00:00:00Z`);
  const intlLocale = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB-u-nu-latn';
  try {
    return {
      weekday: new Intl.DateTimeFormat(intlLocale, { weekday: 'short', timeZone: 'UTC' }).format(date),
      day: new Intl.DateTimeFormat(intlLocale, { day: '2-digit', timeZone: 'UTC' }).format(date),
    };
  } catch {
    return { weekday: '', day: day.slice(8) };
  }
}

export function ChannelSyncView({ timezone }: { timezone: string }) {
  const { confirm, confirmation } = useConfirm();
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();
  const [overview, setOverview] = useState<ChannelOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [revealedOutPaths, setRevealedOutPaths] = useState<Record<string, string>>({});
  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [requestGuard] = useState(createRequestSequenceGuard);
  const [requestAbort] = useState(createAbortableRequestController);

  const [channel, setChannel] = useState<ChannelCode>('booking');
  const [listingName, setListingName] = useState('');
  const [icsUrl, setIcsUrl] = useState('');
  const [direction, setDirection] = useState<'in' | 'out'>('in');

  const load = async (quiet = false) => {
    const signal = requestAbort.begin();
    if (!user) {
      setLoading(false);
      return;
    }
    const requestId = requestGuard.begin();
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const next = await fetchChannelFeeds(signal);
      if (!requestGuard.isCurrent(requestId)) return;
      setOverview(next);
      setRevealedOutPaths({});
      setSelectedId((current) => current ?? next.feeds.find((feed) => feed.direction === 'in')?.id ?? null);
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
  }, [user?.uid]);

  const inbound = useMemo(() => (overview?.feeds ?? []).filter((feed) => feed.direction === 'in'), [overview]);
  const published = useMemo(() => (overview?.feeds ?? []).filter((feed) => feed.direction === 'out'), [overview]);
  const selected = useMemo(
    () => inbound.find((feed) => feed.id === selectedId) ?? inbound[0] ?? null,
    [inbound, selectedId],
  );
  const heldNights = useMemo(() => new Set(selected?.upcomingNights ?? []), [selected]);
  const days = upcomingDays(timezone);
  const heldInView = days.filter((day) => heldNights.has(day)).length;
  const totalNights = inbound.reduce((sum, feed) => sum + feed.takenNights, 0);
  const failed = inbound.filter((feed) => feed.lastStatus === 'failed').length;
  const lastSync = inbound
    .map((feed) => feed.lastSyncedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);

  const handleSync = async (feed: ChannelFeed) => {
    setBusyId(feed.id);
    try {
      const result = await syncChannelFeed(feed.id);
      if (result.ok) {
        showToast(`${t('channels.syncDone')}: +${result.added.length} / -${result.removed.length}`, 'success');
      } else {
        showToast(`${t('channels.syncFailed')} ${errorText(result.error ?? null) ?? ''}`.trim(), 'error');
      }
      await load(true);
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (feed: ChannelFeed) => {
    if (
      !(await confirm({
        title: t('common.delete'),
        description: t('channels.confirmDelete'),
        confirmLabel: t('common.delete'),
      }))
    )
      return;
    setBusyId(feed.id);
    try {
      await removeChannelFeed(feed.id);
      setRevealedOutPaths((current) => {
        const next = { ...current };
        delete next[feed.id];
        return next;
      });
      showToast(t('channels.deleted'), 'success');
      if (selectedId === feed.id) setSelectedId(null);
      await load(true);
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRotate = async (feed: ChannelFeed) => {
    if (
      !(await confirm({
        title: t('channels.rotate'),
        description: t('channels.confirmRotate'),
        confirmLabel: t('channels.rotate'),
      }))
    )
      return;
    setBusyId(feed.id);
    try {
      const rotated = await rotateChannelFeedToken(feed.id);
      await load(true);
      setRevealedOutPaths((current) => ({ ...current, [feed.id]: rotated.outPath }));
      showToast(t('channels.rotated'), 'success');
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      showToast(t('channels.copied'), 'success');
    } catch {
      showToast(t('channels.copyFailed'), 'info');
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const created = await addChannelFeed({
        channel,
        listingName,
        direction,
        icsUrl: direction === 'in' ? icsUrl : null,
      });
      await load(true);
      if (created.outPath) {
        setRevealedOutPaths((current) => ({ ...current, [created.id]: created.outPath! }));
      }
      showToast(t('channels.saved'), 'success');
      setAddOpen(false);
      setListingName('');
      setIcsUrl('');
      setDirection('in');
    } catch (err) {
      setFormError(formatAppError(err, locale));
    } finally {
      setSaving(false);
    }
  };

  const errorText = (code: string | null): string | null => {
    if (!code) return null;
    const key = `channels.err.${code}`;
    const worded = t(key);
    return worded === key ? code : worded;
  };

  const statusChip = (feed: ChannelFeed) => {
    if (feed.lastStatus === 'ok') return <StatusText tone="success">{t('channels.statusOk')}</StatusText>;
    if (feed.lastStatus === 'failed') return <StatusText tone="error">{t('channels.statusFailed')}</StatusText>;
    return <StatusText tone="neutral">{t('channels.statusNew')}</StatusText>;
  };

  return (
    <div className="crm-page-stack">
      <PageHeader
        title={t('channels.title')}
        subtitle={t('channels.subtitle')}
        actions={
          <PageHeaderActions
            primary={
              <Button size="sm" onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4" />
                {t('channels.addFeed')}
              </Button>
            }
          />
        }
      />

      {loading && <LoadingState rows={5} />}

      {!loading && error && <ErrorState message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />}

      {!loading && !error && overview && (
        <>
          <SummaryGrid label={t('channels.title')}>
            <SummaryCard label={t('channels.statFeeds')} value={inbound.length} />
            <SummaryCard label={t('channels.statNights')} value={totalNights} />
            <SummaryCard label={t('channels.statFailed')} value={failed} tone={failed > 0 ? 'error' : undefined} />
            <SummaryCard
              label={t('channels.statLastSync')}
              value={lastSync ? formatDateTime(new Date(lastSync), locale, timezone) : t('channels.never')}
            />
          </SummaryGrid>

          <DataCard
            title={t('channels.publishedTitle')}
            description={t('channels.publishedDesc')}
            count={published.length}
            empty={published.length === 0 ? <EmptyState icon={Link2} title={t('channels.publishedEmpty')} /> : null}
          >
            <RecordList label={t('channels.publishedTitle')}>
              {published.map((feed) => (
                <RecordItem
                  key={feed.id}
                  title={<bdi>{feed.listingName}</bdi>}
                  detail={t(CHANNEL_LABEL[feed.channel])}
                  status={statusChip(feed)}
                  actions={
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const address = publishedAddress(revealedOutPaths[feed.id] ?? feed.outPath);
                          if (address) void copy(address);
                        }}
                        disabled={!revealedOutPaths[feed.id] && !feed.outPath}
                      >
                        <Copy aria-hidden="true" />
                        {t('channels.copy')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={busyId === feed.id}
                        onClick={() => void handleRotate(feed)}
                      >
                        {t('channels.rotate')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void handleDelete(feed)}
                        disabled={busyId === feed.id}
                      >
                        <Trash2 aria-hidden="true" />
                        {t('channels.delete')}
                      </Button>
                    </>
                  }
                >
                  <code
                    dir="ltr"
                    className="crm-cell-line w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--canvas)] px-[var(--space-3)] py-[var(--space-2)] text-start font-mono-tech text-xs text-[var(--muted-foreground)]"
                  >
                    {publishedAddress(revealedOutPaths[feed.id] ?? feed.outPath) ?? (feed.hasOutToken ? t('channels.tokenHidden') : '—')}
                  </code>
                </RecordItem>
              ))}
            </RecordList>
          </DataCard>

          <DataCard
            title={t('channels.readTitle')}
            description={`${t('channels.readDesc')} · ${t('channels.staleHint')} ${overview.staleAfterMinutes}`}
            count={inbound.length}
            empty={
              inbound.length === 0 ? (
                <EmptyState
                  icon={CalendarRange}
                  title={t('channels.readEmpty')}
                  description={t('channels.readEmptyDesc')}
                  action={
                    <Button variant="secondary" onClick={() => setAddOpen(true)}>
                      {t('channels.addFeed')}
                    </Button>
                  }
                />
              ) : null
            }
          >
            <div className="lg:hidden">
              <RecordList label={t('channels.readTitle')}>
                {inbound.map((feed) => (
                  <RecordItem
                    key={feed.id}
                    selected={selected?.id === feed.id}
                    title={
                      <button
                        type="button"
                        onClick={() => setSelectedId(feed.id)}
                        className="cursor-pointer text-start"
                      >
                        <bdi>{feed.listingName}</bdi>
                      </button>
                    }
                    detail={
                      <>
                        <p>
                          {t(CHANNEL_LABEL[feed.channel])}
                          {feed.companyId && feed.companyName && (
                            <>
                              {' · '}
                              <ClientName
                                companyId={feed.companyId}
                                name={feed.companyName}
                                load={fetchCompanyCard}
                                className="hover:text-[var(--accent-text)] hover:underline"
                              />
                            </>
                          )}
                        </p>
                        <p>
                          {t('channels.colLastSync')}:{' '}
                          {feed.lastSyncedAt
                            ? formatDateTime(new Date(feed.lastSyncedAt), locale, timezone)
                            : t('channels.never')}{' '}
                          · {t('channels.colNights')}: {feed.takenNights}
                        </p>
                        {feed.lastStatus === 'failed' && (
                          <p className="text-[var(--error-text)]">{errorText(feed.lastError)}</p>
                        )}
                        {feed.lastStatus === 'failed' && feed.nextRetryAt && (
                          <p>
                            {t('channels.nextRetry')}: {formatDateTime(new Date(feed.nextRetryAt), locale, timezone)}
                          </p>
                        )}
                      </>
                    }
                    status={statusChip(feed)}
                    actions={
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          loading={busyId === feed.id}
                          onClick={() => void handleSync(feed)}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          {busyId === feed.id ? t('channels.syncing') : t('channels.syncNow')}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleDelete(feed)}
                          disabled={busyId === feed.id}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {t('channels.delete')}
                        </Button>
                      </>
                    }
                  />
                ))}
              </RecordList>
            </div>

            <div className="hidden min-w-0 lg:block">
              <Table className="crm-cell-pad crm-uniform-table table-fixed text-start" minInline="narrow">
                <colgroup>
                  <col className="crm-col-narrow" />
                  <col className="crm-col-wide" />
                  <col className="crm-col-wide" />
                  <col />
                  <col className="crm-col-narrow" />
                  <col className="w-36" />
                </colgroup>
                <thead className="text-xs text-[var(--muted-foreground)]">
                  <tr>
                    <TH>{t('channels.colChannel')}</TH>
                    <TH>{t('channels.colListing')}</TH>
                    <TH>{t('channels.colLastSync')}</TH>
                    <TH>{t('channels.colStatus')}</TH>
                    <TH className="text-center">{t('channels.colNights')}</TH>
                    <TH>{t('channels.colActions')}</TH>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {inbound.map((feed) => (
                    <tr
                      key={feed.id}
                      tabIndex={0}
                      aria-current={selected?.id === feed.id ? 'true' : undefined}
                      onClick={() => setSelectedId(feed.id)}
                      onKeyDown={(event) => {
                        if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                          event.preventDefault();
                          setSelectedId(feed.id);
                        }
                      }}
                      className={`cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/60 ${
                        selected?.id === feed.id ? 'bg-[var(--surface-muted)]' : ''
                      }`}
                    >
                      <TD className="whitespace-nowrap text-xs font-medium">{t(CHANNEL_LABEL[feed.channel])}</TD>
                      <TD>
                        <div className="crm-cell-line text-sm text-[var(--foreground)]">{feed.listingName}</div>
                        {feed.companyId && feed.companyName && (
                          <div className="crm-cell-line text-2xs text-[var(--muted-foreground)]">
                            <ClientName
                              companyId={feed.companyId}
                              name={feed.companyName}
                              load={fetchCompanyCard}
                              className="hover:text-[var(--accent-text)] hover:underline"
                            />
                          </div>
                        )}
                      </TD>
                      <TD className="whitespace-nowrap text-xs text-[var(--muted-foreground)]">
                        {feed.lastSyncedAt
                          ? formatDateTime(new Date(feed.lastSyncedAt), locale, timezone)
                          : t('channels.never')}
                      </TD>
                      <TD>
                        <div className="grid min-w-0 gap-[var(--space-1)] leading-snug">
                          {statusChip(feed)}
                          {feed.lastStatus === 'failed' && feed.lastError && (
                            <div className="crm-cell-line text-2xs leading-snug text-[var(--error-text)]">
                              {errorText(feed.lastError)}
                            </div>
                          )}
                          {feed.lastStatus === 'failed' && feed.nextRetryAt && (
                            <div className="crm-cell-line text-2xs leading-snug text-[var(--muted-foreground)]">
                              {t('channels.nextRetry')}: {formatDateTime(new Date(feed.nextRetryAt), locale, timezone)}
                            </div>
                          )}
                        </div>
                      </TD>
                      <TD className="text-center text-xs tabular-nums">{feed.takenNights}</TD>
                      <TD>
                        <div className="flex items-center justify-start gap-[var(--space-1)]">
                          <Button
                            size="sm"
                            variant="outline"
                            loading={busyId === feed.id}
                            onClick={(event) => {
                              event.stopPropagation();
                              void handleSync(feed);
                            }}
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            {busyId === feed.id ? t('channels.syncing') : t('channels.syncNow')}
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={t('channels.delete')}
                            onClick={(event) => {
                              event.stopPropagation();
                              void handleDelete(feed);
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TD>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          </DataCard>
          {selected && (
            <SectionCard
              title={
                <>
                  {t('channels.nightsTitle')} · <bdi>{selected.listingName}</bdi>
                </>
              }
              actions={
                <div className="crm-row text-2xs text-[var(--muted-foreground)]" data-space="loose">
                  <span className="flex items-center gap-[calc(var(--space-1)+var(--space-px)+var(--space-px))]">
                    <span className="inline-block h-2.5 w-2.5 rounded-[var(--radius-xs)] border border-[var(--accent)]/60 bg-[var(--accent)]/25" />
                    {t('channels.legendTaken')}
                  </span>
                  <span className="flex items-center gap-[calc(var(--space-1)+var(--space-px)+var(--space-px))]">
                    <span className="inline-block h-2.5 w-2.5 rounded-[var(--radius-xs)] border border-[var(--border)] bg-[var(--surface)]" />
                    {t('channels.legendFree')}
                  </span>
                  <span className="tabular-nums">
                    {heldInView} / {days.length}
                  </span>
                </div>
              }
            >
              {selected.lastStatus === 'failed' && (selected.lastError || selected.nextRetryAt) && (
                <p className="mb-[var(--space-3)] break-words text-xs leading-normal text-[var(--error-text)]">
                  {errorText(selected.lastError)}
                  {selected.nextRetryAt && (
                    <span className="block text-[var(--muted-foreground)]">
                      {t('channels.nextRetry')}: {formatDateTime(new Date(selected.nextRetryAt), locale, timezone)}
                    </span>
                  )}
                </p>
              )}
              <div className="crm-week-strip">
                {days.map((day) => {
                  const held = heldNights.has(day);
                  const { weekday, day: dayNumber } = dayLabel(day, locale);
                  return (
                    <div
                      key={day}
                      className={`min-w-0 rounded-[var(--radius)] border px-[var(--space-1)] py-[calc(var(--space-1)+var(--space-px)+var(--space-px))] text-center ${
                        held
                          ? 'border-[var(--accent)]/50 bg-[var(--accent)]/15 text-[var(--foreground)]'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)]'
                      }`}
                      title={`${day} · ${held ? t('channels.legendTaken') : t('channels.legendFree')}`}
                    >
                      <div className="truncate text-3xs leading-tight">{weekday}</div>
                      <div className="text-xs font-semibold tabular-nums">{dayNumber}</div>
                    </div>
                  );
                })}
              </div>
              {heldInView === 0 && (
                <p className="mt-[var(--space-2)] text-2xs text-[var(--muted-foreground)]">
                  {t('channels.nightsEmpty')}
                </p>
              )}
            </SectionCard>
          )}
        </>
      )}

      <Dialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={t('channels.addTitle')}
        subtitle={t('channels.addSubtitle')}
        footer={
          <div className="crm-row" data-wrap="false" data-justify="end">
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" form="channel-feed-form" loading={saving}>
              {t('channels.save')}
            </Button>
          </div>
        }
      >
        <Form id="channel-feed-form" className="crm-form-rows" onSubmit={(event) => void submit(event)}>
          <FormField label={t('channels.fieldDirection')}>
            <Select value={direction} onValueChange={(value) => setDirection(value === 'out' ? 'out' : 'in')}>
              <option value="in">{t('channels.directionIn')}</option>
              <option value="out">{t('channels.directionOut')}</option>
            </Select>
          </FormField>
          <FormField label={t('channels.fieldChannel')}>
            <Select value={channel} onValueChange={(value) => setChannel(value as ChannelCode)}>
              {(Object.keys(CHANNEL_LABEL) as ChannelCode[]).map((code) => (
                <option key={code} value={code}>
                  {t(CHANNEL_LABEL[code])}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label={t('channels.fieldListing')}>
            <Input
              value={listingName}
              onChange={(event) => setListingName(event.target.value)}
              placeholder={t('channels.fieldListingPlaceholder')}
              required
            />
          </FormField>
          {direction === 'in' && (
            <FormField label={t('channels.fieldUrl')}>
              <Input
                dir="ltr"
                value={icsUrl}
                onChange={(event) => setIcsUrl(event.target.value)}
                placeholder="https://ical.booking.com/v1/export?t=…"
                required
              />
            </FormField>
          )}
          {formError && (
            <div
              role="alert"
              className="rounded-[var(--radius)] border border-[var(--error)]/40 bg-[var(--error-muted)] p-[calc(var(--space-2)+var(--space-px)+var(--space-px))] text-xs text-[var(--error-text)]"
            >
              {formError}
            </div>
          )}
        </Form>
      </Dialog>
      {confirmation}
    </div>
  );
}
