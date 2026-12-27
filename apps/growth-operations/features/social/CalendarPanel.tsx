import { Alert } from '@aqar/ui/layout';
import { SectionCard } from '@aqar/ui/workspace';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarClock, PenLine, Sparkles } from 'lucide-react';
import { Button, FormField, Input, Progress, Select, Textarea } from '@aqar/ui/primitives';
import { formatDateTime } from '@aqar/ui/formatting';
import { MonthField } from '@aqar/ui/month-field';
import { useI18n } from '@aqar/i18n';
import {
  createCalendar,
  fetchAccounts,
  fetchCalendar,
  fetchCalendars,
  generateStep,
  rejectPost,
  schedulePost,
  type SocialAccount,
  type SocialCalendar,
  type SocialCalendarDetail,
  type SocialPost,
} from './socialService';
import { socialErrorCode } from './socialErrors';
import { socialCopy, socialScreenError, writeFailureText } from './socialCopy';
import { postInstant } from './postSchedule';
import { PostEditor } from './PostEditor';

function nextMonth(): string {
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return next.toISOString().slice(0, 7);
}

/**
 * A month: the slots first, then the words.
 *
 * Creating the month costs nothing and calls no model - it lays out the days, the formats and the
 * market entry each post answers. "اكتب الشهر" then fills the slots a few at a time, and the screen
 * asks again until the month is full, so a slow model never sits inside one request.
 */
export function CalendarPanel() {
  const { t, locale } = useI18n();
  const copy = socialCopy(locale);
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [accountId, setAccountId] = useState('');
  const [month, setMonth] = useState(nextMonth());
  const [audience, setAudience] = useState<'guest' | 'owner'>('guest');
  const [perWeek, setPerWeek] = useState('4');
  const [season, setSeason] = useState('');
  const [offers, setOffers] = useState('');
  const [events, setEvents] = useState('');
  const [notes, setNotes] = useState('');
  const [calendars, setCalendars] = useState<SocialCalendar[]>([]);
  const [detail, setDetail] = useState<SocialCalendarDetail | null>(null);
  const [openPost, setOpenPost] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actingOn, setActingOn] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const stop = useRef(false);

  const loadAccounts = useCallback(async () => {
    try {
      const response = await fetchAccounts();
      setAccounts(response.accounts);
      if (!accountId && response.accounts[0]) setAccountId(response.accounts[0].id);
    } catch (err) {
      setError(socialScreenError(t, locale, err));
    }
  }, [accountId, locale, t]);

  const loadCalendars = useCallback(async () => {
    try {
      setCalendars(await fetchCalendars(accountId || undefined));
    } catch (err) {
      setError(socialScreenError(t, locale, err));
    }
  }, [accountId, locale, t]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  useEffect(() => {
    void loadCalendars();
  }, [loadCalendars]);

  const openCalendar = async (id: string) => {
    try {
      setDetail(await fetchCalendar(id));
      setOpenPost(null);
    } catch (err) {
      setError(socialScreenError(t, locale, err));
    }
  };

  const create = async () => {
    if (!accountId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await createCalendar({
        accountId,
        month,
        audience,
        perWeek: Number(perWeek) || 4,
        brief: {
          season: season || undefined,
          offers: offers
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean),
          events: events
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean),
          notes: notes || undefined,
        },
      });
      setDetail(response);
      await loadCalendars();
      setNotice(t('social.calendar.created'));
    } catch (err) {
      const existing = (err as { body?: { calendarId?: unknown } }).body?.calendarId;
      if (socialErrorCode(err) === 'month_exists' && typeof existing === 'string') {
        await openCalendar(existing);
        setNotice(copy.monthExists);
        return;
      }
      setError(socialScreenError(t, locale, err));
    } finally {
      setBusy(false);
    }
  };

  const write = async () => {
    if (!detail) return;
    stop.current = false;
    setWriting(true);
    setError(null);
    setNotice(null);
    try {
      let written = detail.posts.filter((post) => post.caption).length;
      for (let step = 0; step < 40; step += 1) {
        const result = await generateStep(detail.calendar.id, 2);
        const refreshed = await fetchCalendar(detail.calendar.id);
        setDetail(refreshed);
        if (stop.current || result.finished) break;
        // A step that wrote nothing asks for the same posts again, and every ask is a paid call.
        if (result.generated <= written) {
          setError(
            copy.writeStopped(result.planned - result.generated, writeFailureText(result.failures?.[0]?.code, locale)),
          );
          break;
        }
        written = result.generated;
      }
      await loadCalendars();
    } catch (err) {
      setError(socialScreenError(t, locale, err));
    } finally {
      setWriting(false);
    }
  };

  const putPost = (post: SocialPost) => {
    setDetail((current) =>
      current ? { ...current, posts: current.posts.map((entry) => (entry.id === post.id ? post : entry)) } : current,
    );
  };

  const account = detail ? accounts.find((entry) => entry.id === detail.calendar.account_id) : undefined;
  const timezone = detail?.calendar.timezone || 'Africa/Cairo';
  const whenText = (value: Date | string) => formatDateTime(new Date(value), locale, timezone);

  const schedule = async (post: SocialPost) => {
    setError(null);
    setNotice(null);
    const { at, offsetMinutes } = postInstant(post.date, post.time, timezone);
    if (at.getTime() <= Date.now()) {
      setError(copy.past);
      return;
    }
    if (account?.status !== 'connected') {
      setError(copy.notConnected);
      return;
    }
    setActingOn(post.id);
    try {
      const result = await schedulePost(post.id, offsetMinutes);
      putPost({ ...post, status: 'scheduled', scheduledAt: result.at });
      const missingMedia = post.format !== 'text' && !post.mediaUrl;
      setNotice(`${copy.scheduled(whenText(result.at))}${missingMedia ? ` ${copy.noMedia}` : ''}`);
    } catch (err) {
      setError(socialScreenError(t, locale, err));
    } finally {
      setActingOn(null);
    }
  };

  const stopPublishing = async (post: SocialPost) => {
    setError(null);
    setNotice(null);
    setActingOn(post.id);
    try {
      await rejectPost(post.id);
      putPost({ ...post, status: 'rejected' });
      setNotice(copy.stopped);
    } catch (err) {
      setError(socialScreenError(t, locale, err));
    } finally {
      setActingOn(null);
    }
  };

  const onSaved = (post: SocialPost) => {
    putPost(post);
    // Saving a new day or time does not move the publishing time by itself, so a scheduled post
    // would still go out at the old one.
    if (post.status !== 'scheduled') return;
    if (post.scheduledAt && postInstant(post.date, post.time, timezone).at.getTime() === Date.parse(post.scheduledAt))
      return;
    void schedule(post);
  };

  const filled = detail ? detail.posts.filter((post) => post.caption).length : 0;
  const planned = detail ? detail.posts.length : 0;

  return (
    <div className="crm-page-stack">
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <SectionCard title={t('social.calendar.newTitle')}>
        <div className="crm-grid-3">
          <FormField label={t('social.calendar.account')}>
            <Select value={accountId} onValueChange={setAccountId}>
              <option value="">{t('common.none')}</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.displayName ?? account.externalId ?? account.id}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label={t('social.calendar.month')}>
            <MonthField value={month} onChange={setMonth} />
          </FormField>
          <FormField label={t('social.calendar.audience')}>
            <Select value={audience} onValueChange={(value) => setAudience(value as 'guest' | 'owner')}>
              <option value="guest">{t('social.calendar.audienceGuest')}</option>
              <option value="owner">{t('social.calendar.audienceOwner')}</option>
            </Select>
          </FormField>
          <FormField label={t('social.calendar.perWeek')}>
            <Input type="number" min={1} max={7} value={perWeek} onChange={(event) => setPerWeek(event.target.value)} />
          </FormField>
          <FormField label={t('social.calendar.season')}>
            <Input
              value={season}
              onChange={(event) => setSeason(event.target.value)}
              placeholder={t('social.calendar.seasonHint')}
            />
          </FormField>
          <FormField label={t('social.calendar.events')}>
            <Textarea
              rows={2}
              value={events}
              onChange={(event) => setEvents(event.target.value)}
              placeholder={t('social.calendar.eventsHint')}
            />
          </FormField>
          <FormField label={t('social.calendar.offers')} className="md:col-span-2">
            <Textarea
              rows={2}
              value={offers}
              onChange={(event) => setOffers(event.target.value)}
              placeholder={t('social.calendar.offersHint')}
            />
          </FormField>
          <FormField label={t('social.calendar.notes')}>
            <Textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} />
          </FormField>
          <div className="md:col-span-3 flex items-center gap-[var(--space-3)]">
            <Button onClick={() => void create()} loading={busy} disabled={!accountId || !month}>
              {t('social.calendar.create')}
            </Button>
            <span className="text-xs text-[var(--muted-foreground)]">{t('social.calendar.createHint')}</span>
          </div>
        </div>
      </SectionCard>

      {calendars.length > 0 && (
        <SectionCard title={t('social.calendar.existing')}>
          <div className="crm-row">
            {calendars.map((calendar) => (
              <Button
                key={calendar.id}
                size="sm"
                variant={detail?.calendar.id === calendar.id ? 'primary' : 'secondary'}
                onClick={() => void openCalendar(calendar.id)}
              >
                {calendar.month} · {calendar.display_name ?? calendar.account_id.slice(0, 6)}
              </Button>
            ))}
          </div>
        </SectionCard>
      )}

      {detail && (
        <SectionCard
          title={
            <>
              {detail.calendar.month} · {detail.calendar.display_name ?? ''}
            </>
          }
        >
          <div className="crm-row" data-space="loose">
            <Button onClick={() => void write()} loading={writing} disabled={filled >= planned}>
              <Sparkles className="w-4 h-4" />
              {t('social.calendar.generate')}
            </Button>
            {writing && (
              <Button
                variant="ghost"
                onClick={() => {
                  stop.current = true;
                }}
              >
                {t('common.cancel')}
              </Button>
            )}
            <div className="min-w-[var(--control-min-width)] flex-1">
              <Progress
                value={filled}
                max={Math.max(planned, 1)}
                label={`${t('social.calendar.progress')} ${filled}/${planned}`}
              />
            </div>
            <span className="text-xs text-[var(--muted-foreground)]">
              {filled}/{planned}
            </span>
          </div>
          <p className="text-xs text-[var(--muted-foreground)]">{t('social.calendar.batchHint')}</p>

          <div className="crm-grid-3">
            {detail.posts.map((post) => (
              <div key={post.id} className="rounded-[var(--radius)] border border-[var(--border)] p-[var(--space-3)]">
                <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                  <span>
                    {post.date} · {post.time}
                  </span>
                  <span>{t(`social.formats.${post.format}`)}</span>
                </div>
                <div className="mt-[var(--space-1)] text-sm font-medium text-[var(--foreground)]">
                  {post.headline || post.pain?.title || t('social.calendar.unwritten')}
                </div>
                <div className="mt-[var(--space-1)] text-xs text-[var(--muted-foreground)]">
                  {t(`social.pillars.${post.pillar}`)} · {t(`social.status.${post.status}`)}
                </div>
                {post.caption && (
                  <p className="mt-[var(--space-2)] line-clamp-3 text-xs leading-normal text-[var(--muted-foreground)]">
                    {post.caption}
                  </p>
                )}
                {post.status === 'scheduled' && post.scheduledAt && (
                  <p className="mt-[var(--space-2)] text-xs font-medium text-[var(--accent-text)]">
                    {copy.goesOut(whenText(post.scheduledAt))}
                  </p>
                )}
                {post.status === 'approved' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="mt-[var(--space-2)]"
                    loading={actingOn === post.id}
                    onClick={() => void schedule(post)}
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    {copy.schedule}
                  </Button>
                )}
                {post.status === 'scheduled' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="mt-[var(--space-2)]"
                    loading={actingOn === post.id}
                    onClick={() => void stopPublishing(post)}
                  >
                    {copy.stop}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="mt-[var(--space-2)]"
                  onClick={() => setOpenPost(openPost === post.id ? null : post.id)}
                >
                  <PenLine className="w-3.5 h-3.5" />
                  {t('social.post.edit')}
                </Button>
                {openPost === post.id && (
                  <div className="mt-[var(--space-2)] border-t border-[var(--border)] pt-[var(--space-3)]">
                    <PostEditor post={post} onSaved={onSaved} />
                  </div>
                )}
              </div>
            ))}
          </div>
        </SectionCard>
      )}
    </div>
  );
}
