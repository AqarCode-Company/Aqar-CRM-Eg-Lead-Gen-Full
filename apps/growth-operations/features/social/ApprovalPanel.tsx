import { useCallback, useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { Button, Card, CardContent, CardHeader, CardTitle, StatusText } from '@aqar/ui/primitives';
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
import { SocialNotice } from './SocialNotice';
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
        setError(result.refused[0]?.reason === 'empty' ? t('social.approval.refusedEmpty') : t('social.approval.refused'));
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
    <div className="section-stack">
      {error && <SocialNotice tone="error">{error}</SocialNotice>}
      {notice && <SocialNotice tone="success">{notice}</SocialNotice>}

      <Card className="crm-panel">
        <CardHeader>
          <CardTitle>{t('social.approval.months')}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-[var(--space-2)]">
          {calendars.length === 0 && <p className="text-sm text-[var(--muted-foreground)]">{t('social.approval.empty')}</p>}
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
        </CardContent>
      </Card>

      {posts.length === 0 ? (
        <Card className="crm-panel">
          <CardContent className="p-[var(--space-6)] text-sm text-[var(--muted-foreground)]">{t('social.approval.nothing')}</CardContent>
        </Card>
      ) : (
        posts.map((post) => (
          <Card key={post.id}>
            <CardHeader>
              <CardTitle>
                {post.date} · {post.time} · {t(`social.formats.${post.format}`)}
              </CardTitle>
            </CardHeader>
            <CardContent className="card-rows">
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
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
