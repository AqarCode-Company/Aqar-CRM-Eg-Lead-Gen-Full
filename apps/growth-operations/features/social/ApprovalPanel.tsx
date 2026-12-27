import { Alert } from '@aqar/ui/layout';
import { EmptyState } from '@aqar/ui/primitives';
import { SectionCard } from '@aqar/ui/workspace';
import { useCallback, useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { Button } from '@aqar/ui/primitives';
import { useI18n } from '@aqar/i18n';
import {
  approvePosts,
  fetchCalendar,
  fetchCalendars,
  rejectPost,
  type SocialCalendar,
  type SocialPost,
} from './socialService';
import { socialErrorText } from './socialErrors';
import { PostEditor } from './PostEditor';

/**
 * The approval queue: what the model wrote and he has not looked at yet.
 *
 * Approving is per post, because that is the unit he is actually reading. Approving a whole month
 * is there for the case he has read it all, and it is the same call with the calendar named, so a
 * month approved in one press and a month approved one post at a time end in the same state.
 */
export function ApprovalPanel() {
  const { t } = useI18n();
  const [calendars, setCalendars] = useState<SocialCalendar[]>([]);
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await fetchCalendars();
      setCalendars(list);
      // Every calendar, not the first six: a waiting post in a later calendar never reached the
      // per-post queue and could only be approved through approve-all, with no sign it was missing.
      const details = await Promise.all(list.map((calendar) => fetchCalendar(calendar.id).catch(() => null)));
      const waiting: SocialPost[] = [];
      for (const detail of details) {
        if (!detail) continue;
        for (const post of detail.posts) {
          if (post.caption && (post.status === 'draft' || post.status === 'in_review' || post.status === 'rejected')) {
            waiting.push(post);
          }
        }
      }
      setPosts(waiting.sort((left, right) => left.date.localeCompare(right.date)));
    } catch (err) {
      setError(socialErrorText(t, err));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const approve = async (id: string) => {
    setBusy(id);
    setError(null);
    setNotice(null);
    try {
      const result = await approvePosts({ id });
      if (result.count) {
        setNotice(t('social.approval.approvedOne'));
        setPosts((current) => current.filter((post) => post.id !== id));
      } else {
        setError(
          result.refused[0]?.reason === 'empty' ? t('social.approval.refusedEmpty') : t('social.approval.refused'),
        );
      }
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setBusy(null);
    }
  };

  const reject = async (id: string) => {
    setBusy(id);
    try {
      await rejectPost(id);
      setPosts((current) => current.filter((post) => post.id !== id));
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setBusy(null);
    }
  };

  const approveMonth = async (calendarId: string) => {
    setBusy(calendarId);
    setError(null);
    try {
      const result = await approvePosts({ calendarId });
      setNotice(`${t('social.approval.approvedCount')}: ${result.count}`);
      await load();
    } catch (err) {
      setError(socialErrorText(t, err));
    } finally {
      setBusy(null);
    }
  };

  const onSaved = (post: SocialPost) => {
    setPosts((current) => current.map((entry) => (entry.id === post.id ? post : entry)));
  };

  return (
    <div className="crm-page-stack">
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <SectionCard title={t('social.approval.months')}>
        <div className="crm-row">
          {calendars.length === 0 && (
            <p className="text-sm text-[var(--muted-foreground)]">{t('social.approval.empty')}</p>
          )}
          {calendars.map((calendar) => (
            <Button
              key={calendar.id}
              size="sm"
              variant="secondary"
              loading={busy === calendar.id}
              onClick={() => void approveMonth(calendar.id)}
            >
              {t('social.approval.approveAll')} · {calendar.month}
            </Button>
          ))}
        </div>
      </SectionCard>

      {posts.length === 0 ? (
        <EmptyState icon={Check} headingLevel={2} title={t('social.approval.nothing')} />
      ) : (
        posts.map((post) => (
          <SectionCard
            key={post.id}
            title={
              <>
                {post.date} · {post.time} · {t(`social.formats.${post.format}`)}
              </>
            }
          >
            <PostEditor post={post} onSaved={onSaved} />
            <div className="flex flex-wrap gap-[var(--space-2)]">
              <Button size="sm" loading={busy === post.id} onClick={() => void approve(post.id)}>
                <Check className="w-4 h-4" />
                {t('social.post.approve')}
              </Button>
              <Button size="sm" variant="danger" loading={busy === post.id} onClick={() => void reject(post.id)}>
                <X className="w-4 h-4" />
                {t('social.post.reject')}
              </Button>
            </div>
          </SectionCard>
        ))
      )}
    </div>
  );
}
