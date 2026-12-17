import { useEffect, useMemo, useState } from 'react';
import { CalendarRange, Copy, Link2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useAuth } from '../../firebase/AuthProvider';
import { useI18n } from '../../i18n/I18nContext';
import { useToast } from '../../components/feedback/ToastContext';
import { Table } from '../../components/ui/Controls';
import { Form } from '../../components/ui/Form';
import { formatAppError } from '../../lib/errors';
import { formatDateTime } from '../../lib/formatting';
import { createAbortableRequestController, createRequestSequenceGuard } from '../../lib/requestSequence';
import {
  addChannelFeed,
  fetchChannelFeeds,
  removeChannelFeed,
  rotateChannelFeedToken,
  syncChannelFeed,
  type ChannelCode,
  type ChannelFeed,
  type ChannelOverview,
} from '../../services/channelService';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  LoadingState,
  Select,
  StatusText,
} from '../../components/ui/Primitives';

const CHANNEL_LABEL: Record<ChannelCode, string> = {
  booking: 'channels.channelBooking',
  airbnb: 'channels.channelAirbnb',
  expedia: 'channels.channelExpedia',
  other: 'channels.channelOther',
};

/** The next 28 days, as the days a property would look at before quoting a stay. */
function upcomingDays(count = 28): string[] {
  const days: string[] = [];
  const cursor = new Date();
  cursor.setUTCHours(0, 0, 0, 0);
  for (let index = 0; index < count; index += 1) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

/** The feed address on whatever host the app is actually served from. */
function feedAddress(path: string | null): string | null {
  if (!path) return null;
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  return path.startsWith('http') ? path : `${origin}${path}`;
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
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const { showToast } = useToast();
  const [overview, setOverview] = useState<ChannelOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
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
        showToast(`${t('channels.syncFailed')} ${result.error ?? ''}`.trim(), 'error');
      }
      await load(true);
    } catch (err) {
      showToast(formatAppError(err, locale), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (feed: ChannelFeed) => {
    if (!window.confirm(t('channels.confirmDelete'))) return;
    setBusyId(feed.id);
    try {
      await removeChannelFeed(feed.id);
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
    if (!window.confirm(t('channels.confirmRotate'))) return;
    setBusyId(feed.id);
    try {
      await rotateChannelFeedToken(feed.id);
      showToast(t('channels.rotated'), 'success');
      await load(true);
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
      await addChannelFeed({
        channel,
        listingName,
        direction,
        icsUrl: direction === 'in' ? icsUrl : null,
      });
      showToast(t('channels.saved'), 'success');
      setAddOpen(false);
      setListingName('');
      setIcsUrl('');
      setDirection('in');
      await load(true);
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[var(--foreground)]">{t('channels.title')}</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--muted-foreground)]">{t('channels.subtitle')}</p>
        </div>
        <Button onClick={() => setAddOpen(true)}>
          <Plus className="me-1.5 h-4 w-4" />
          {t('channels.addFeed')}
        </Button>
      </div>

      {loading && <LoadingState rows={5} />}

      {!loading && error && (
        <ErrorState message={error} onRetry={() => void load()} retryLabel={t('common.retry')} />
      )}

      {!loading && !error && overview && (
        <>
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            {[
              { label: t('channels.statFeeds'), value: String(inbound.length) },
              { label: t('channels.statNights'), value: String(totalNights) },
              { label: t('channels.statFailed'), value: String(failed), tone: failed > 0 ? 'error' : undefined },
              {
                label: t('channels.statLastSync'),
                value: lastSync ? formatDateTime(new Date(lastSync), locale, timezone) : t('channels.never'),
              },
            ].map((stat) => (
              <Card key={stat.label}>
                <CardContent className="py-2.5">
                  <div className="text-[11px] leading-4 text-[var(--muted-foreground)]">{stat.label}</div>
                  <div
                    className={`mt-0.5 text-sm font-semibold tabular-nums leading-5 sm:text-base ${
                      stat.tone === 'error' ? 'text-[var(--error)]' : 'text-[var(--foreground)]'
                    }`}
                  >
                    {stat.value}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-[var(--accent)]" />
                {t('channels.publishedTitle')}
              </CardTitle>
              <CardDescription>{t('channels.publishedDesc')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {published.length === 0 && (
                <p className="rounded-lg border border-dashed border-[var(--border)] px-4 py-6 text-center text-xs text-[var(--muted-foreground)]">
                  {t('channels.publishedEmpty')}
                </p>
              )}
              {published.map((feed) => (
                <div
                  key={feed.id}
                  className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-3 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--foreground)]">{feed.listingName}</span>
                      <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[11px] text-[var(--muted-foreground)]">
                        {t(CHANNEL_LABEL[feed.channel])}
                      </span>
                      {statusChip(feed)}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <code
                        dir="ltr"
                        className="max-w-full truncate rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 font-mono-tech text-[11px] text-[var(--muted-foreground)]"
                      >
                        {feedAddress(feed.outPath) ?? '—'}
                      </code>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const address = feedAddress(feed.outPath);
                          if (address) void copy(address);
                        }}
                        disabled={!feed.outPath}
                      >
                        <Copy className="me-1.5 h-3.5 w-3.5" />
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
                        <Trash2 className="me-1.5 h-3.5 w-3.5" />
                        {t('channels.delete')}
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarRange className="h-4 w-4 text-[var(--accent)]" />
                {t('channels.readTitle')}
              </CardTitle>
              <CardDescription>
                {t('channels.readDesc')} · {t('channels.staleHint')} {overview.staleAfterMinutes}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {inbound.length === 0 ? (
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
              ) : (
                <>
                <ul className="space-y-2.5 lg:hidden">
                  {inbound.map((feed) => (
                    <li
                      key={feed.id}
                      className={`rounded-xl border p-3 ${
                        selected?.id === feed.id
                          ? 'border-[var(--accent)]/50 bg-[var(--surface-muted)]'
                          : 'border-[var(--border)] bg-[var(--surface-secondary)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedId(feed.id)}
                        className="w-full text-start"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[var(--muted-foreground)]">
                            {t(CHANNEL_LABEL[feed.channel])}
                          </span>
                          {statusChip(feed)}
                        </div>
                        <div className="mt-1 text-sm font-semibold text-[var(--foreground)]">{feed.listingName}</div>
                        {feed.companyName && (
                          <div className="text-[11px] text-[var(--muted-foreground)]">{feed.companyName}</div>
                        )}
                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--muted-foreground)]">
                          <span>
                            {t('channels.colLastSync')}:{' '}
                            {feed.lastSyncedAt
                              ? formatDateTime(new Date(feed.lastSyncedAt), locale, timezone)
                              : t('channels.never')}
                          </span>
                          <span className="tabular-nums">
                            {t('channels.colNights')}: {feed.takenNights}
                          </span>
                        </div>
                        {feed.lastStatus === 'failed' && feed.lastError && (
                          <p className="mt-1.5 text-[11px] leading-5 text-[var(--error)]">{errorText(feed.lastError)}</p>
                        )}
                      </button>
                      <div className="mt-2.5 flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          loading={busyId === feed.id}
                          onClick={() => void handleSync(feed)}
                        >
                          <RefreshCw className="me-1.5 h-3.5 w-3.5" />
                          {busyId === feed.id ? t('channels.syncing') : t('channels.syncNow')}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleDelete(feed)}
                          disabled={busyId === feed.id}
                        >
                          <Trash2 className="me-1.5 h-3.5 w-3.5" />
                          {t('channels.delete')}
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="hidden lg:block">
                <Table>
                  <thead>
                    <tr>
                      <th scope="col">{t('channels.colChannel')}</th>
                      <th scope="col">{t('channels.colListing')}</th>
                      <th scope="col">{t('channels.colLastSync')}</th>
                      <th scope="col">{t('channels.colStatus')}</th>
                      <th scope="col">{t('channels.colNights')}</th>
                      <th scope="col">{t('channels.colActions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inbound.map((feed) => (
                      <tr
                        key={feed.id}
                        tabIndex={0}
                        aria-selected={selected?.id === feed.id}
                        onClick={() => setSelectedId(feed.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setSelectedId(feed.id);
                          }
                        }}
                        className={`cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/60 ${
                          selected?.id === feed.id ? 'bg-[var(--surface-muted)]' : ''
                        }`}
                      >
                        <td className="whitespace-nowrap text-xs font-medium">{t(CHANNEL_LABEL[feed.channel])}</td>
                        <td>
                          <div className="text-sm text-[var(--foreground)]">{feed.listingName}</div>
                          {feed.companyName && (
                            <div className="text-[11px] text-[var(--muted-foreground)]">{feed.companyName}</div>
                          )}
                        </td>
                        <td className="whitespace-nowrap text-xs text-[var(--muted-foreground)]">
                          {feed.lastSyncedAt
                            ? formatDateTime(new Date(feed.lastSyncedAt), locale, timezone)
                            : t('channels.never')}
                        </td>
                        <td>
                          <div className="space-y-1">
                            {statusChip(feed)}
                            {feed.lastStatus === 'failed' && feed.lastError && (
                              <div className="max-w-[280px] text-[11px] leading-4 text-[var(--error)]">
                                {errorText(feed.lastError)}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap text-xs tabular-nums">{feed.takenNights}</td>
                        <td>
                          <div className="flex items-center gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              loading={busyId === feed.id}
                              onClick={(event) => {
                                event.stopPropagation();
                                void handleSync(feed);
                              }}
                            >
                              <RefreshCw className="me-1.5 h-3.5 w-3.5" />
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
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                </div>
                </>
              )}

              {selected && (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[var(--foreground)]">
                      {t('channels.nightsTitle')} · {selected.listingName}
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-[var(--muted-foreground)]">
                      <span className="flex items-center gap-1.5">
                        <span className="inline-block h-2.5 w-2.5 rounded-sm border border-[var(--accent)]/60 bg-[var(--accent)]/25" />
                        {t('channels.legendTaken')}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="inline-block h-2.5 w-2.5 rounded-sm border border-[var(--border)] bg-[var(--surface)]" />
                        {t('channels.legendFree')}
                      </span>
                      <span className="tabular-nums">
                        {heldNights.size} / {upcomingDays().length}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {upcomingDays().map((day) => {
                      const held = heldNights.has(day);
                      const { weekday, day: dayNumber } = dayLabel(day, locale);
                      return (
                        <div
                          key={day}
                          className={`rounded-lg border px-1 py-1.5 text-center ${
                            held
                              ? 'border-[var(--accent)]/50 bg-[var(--accent)]/15 text-[var(--foreground)]'
                              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)]'
                          }`}
                          title={day}
                        >
                          <div className="text-[10px] leading-3">{weekday}</div>
                          <div className="text-xs font-semibold tabular-nums">{dayNumber}</div>
                        </div>
                      );
                    })}
                  </div>
                  {heldNights.size === 0 && (
                    <p className="mt-2 text-[11px] text-[var(--muted-foreground)]">{t('channels.nightsEmpty')}</p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <Dialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={t('channels.addTitle')}
        subtitle={t('channels.addSubtitle')}
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" form="channel-feed-form" loading={saving}>
              {t('channels.save')}
            </Button>
          </div>
        }
      >
        <Form id="channel-feed-form" className="space-y-3" onSubmit={(event) => void submit(event)}>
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
            <div role="alert" className="rounded-lg border border-[var(--error)]/40 bg-[var(--error-muted)] p-2.5 text-xs text-[var(--error)]">
              {formError}
            </div>
          )}
        </Form>
      </Dialog>
    </div>
  );
}
